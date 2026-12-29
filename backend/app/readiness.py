"""Diagnostic, matched holdout baselines with preprocessing learned from train only."""

from collections import Counter

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import accuracy_score, f1_score, mean_absolute_error, root_mean_squared_error
from sklearn.model_selection import GroupShuffleSplit
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from .ingest import require
from .profile import missing, number, profile, role
from .revisions import rows


def fit(table, train, test, target, classification):
    train_rows = {i: table[i] for i in train}
    profiles, _, _ = profile(train_rows)
    numeric = []
    categorical = []
    for p in profiles:
        c = p["name"]
        if c == target or p["distinct"] < 2:
            continue
        present = [row[c] for row in train_rows.values() if not missing(row[c])]
        if all(str(r[c]) == str(r[target]) for r in train_rows.values()):
            continue
        if p["kind"] == "number" and all(number(x) is not None for x in present):
            numeric.append(c)
        elif p["kind"] == "category" and p["distinct"] <= min(50, len(train) // 2):
            categorical.append(c)
    if not numeric + categorical:
        raise ValueError("No usable features")

    def split(ids):
        x = pd.DataFrame(
            [
                {c: number(table[i][c]) for c in numeric}
                | {c: ("" if missing(table[i][c]) else str(table[i][c])) for c in categorical}
                for i in ids
            ]
        )
        y = [str(table[i][target]) if classification else number(table[i][target]) for i in ids]
        return x, y

    a, b = split(train)
    x, y = split(test)
    pre = ColumnTransformer(
        [
            ("num", make_pipeline(SimpleImputer(strategy="median"), StandardScaler()), numeric),
            ("cat", OneHotEncoder(handle_unknown="ignore"), categorical),
        ]
    )
    model = make_pipeline(
        pre,
        LogisticRegression(max_iter=500, random_state=42)
        if classification
        else Ridge(solver="lsqr"),
    )
    model.fit(a, b)
    pred = model.predict(x)
    metrics = dict(train_rows=len(a), test_rows=len(x))
    if classification:
        metrics.update(
            accuracy=accuracy_score(y, pred),
            macro_f1=f1_score(y, pred, average="macro", zero_division=0),
        )
    else:
        metrics.update(mae=mean_absolute_error(y, pred), rmse=root_mean_squared_error(y, pred))
    coef = np.abs(model[-1].coef_)
    if coef.ndim > 1:
        coef = coef.mean(axis=0)
    return metrics, dict(zip(pre.get_feature_names_out(), coef.tolist(), strict=True))


def assess(d, target, task):
    require(target in d["columns"], "Unknown target")
    table, source = rows(d), rows(d, True)
    profiles, numeric, corr = profile(table)
    classification = task == "classification"
    warnings = []
    tips = [
        "Fit imputers and encoders inside each training fold.",
        "Try logistic regression and a tree classifier."
        if classification
        else "Compare Ridge against a tree regressor.",
    ]
    limits = [
        "Single grouped holdout. Review time order, entity groups and target provenance before relying on it. Absolute coefficients describe the working baseline."
    ]
    result = dict(
        version=d["version"],
        target=target,
        task=task,
        findings=warnings,
        recommendations=tips,
        baseline={},
        original_baseline={},
        importance={},
        limitations=limits,
    )
    if len(table) < 100:
        warnings.append("Small sample size. Expect unstable validation scores.")
    if any(p["missing"] for p in profiles):
        warnings.append("Missing values are present. Rows lacking a usable target are excluded.")
    for p in profiles:
        c = p["name"]
        if p["distinct"] <= 1 or max(p["top"].values(), default=0) >= 0.98 * len(table):
            warnings.append(f"{c} is constant or nearly constant.")
        if c == target:
            continue
        if p["kind"] == "identifier" or p["kind"] != "number" and p["distinct"] > len(table) * 0.8:
            warnings.append(f"{c} may identify records or have high cardinality.")
        if p["kind"] == "number" and numeric[c].isna().sum() > p["missing"]:
            warnings.append(f"{c} contains mixed numeric and text values.")
        if all(str(r[c]) == str(r[target]) for r in table.values()) or role(target) in role(
            c
        ).split("_"):
            warnings.append(f"{c} may leak the target. Verify availability at prediction time.")
    for c in corr:
        for k, r in corr[c].items():
            if c < k and abs(r) > 0.95:
                warnings.append(
                    f"{c} and {k} have correlation {r:.3f}. Check "
                    + ("target leakage." if target in (c, k) else "multicollinearity.")
                )
    if numeric.shape[1] >= 2:
        tips.append("Standardize numeric inputs for linear and distance-based models.")
        features = numeric.drop(columns=[target], errors="ignore").dropna()
        if (
            2 <= features.shape[1] < len(features)
            and np.linalg.matrix_rank((features - features.mean()).to_numpy()) < features.shape[1]
        ):
            warnings.append("Numeric predictors have a rank deficiency. Remove redundant features.")
    ids = [
        i
        for i, r in table.items()
        if not missing(r[target]) and (classification or number(r[target]) is not None)
    ]
    counts = Counter(str(table[i][target]) for i in ids)
    if classification and counts and min(counts.values()) < 0.2 * max(counts.values()):
        warnings.append("Class imbalance. Inspect per-class recall and use stratified validation.")
    # Union equal feature vectors in either version to prevent crossing the split.
    groups = {i: i for i in ids}

    def root(i):
        while i != groups[i]:
            groups[i] = groups[groups[i]]
            i = groups[i]
        return i

    for data in [source, table]:
        seen = {}
        for i in ids:
            key = tuple(str(x) for c, x in data[i].items() if c != target)
            groups[root(i)] = root(seen.setdefault(key, i))
    labels = [root(i) for i in ids]
    if len(set(labels)) < len(ids):
        warnings.append("Repeated feature rows detected. Equal vectors share a split.")
    if len(ids) < 30 or len(set(labels)) < 10 or (classification and not 2 <= len(counts) <= 30):
        limits.append(
            "Baseline skipped. Need 30 labeled rows, 10 distinct feature groups and 2–30 classes for classification."
        )
        return result
    if d["state"]["work"]["estimated"] or any(source[i][target] != table[i][target] for i in table):
        limits.append(
            "Comparison withheld after data-derived estimates or target changes to avoid leakage."
        )
        return result
    split = GroupShuffleSplit(n_splits=1, test_size=0.25, random_state=42)
    train, test = ([ids[i] for i in idx] for idx in next(split.split(ids, groups=labels)))
    if classification and {str(table[i][target]) for i in train} != set(counts):
        limits.append("Training partition lacks a class. Use more independent groups.")
        return result
    try:
        baseline, importance = fit(table, train, test, target, classification)
        original, _ = fit(source, train, test, target, classification)
        result.update(baseline=baseline, importance=importance, original_baseline=original)
        limits.append(
            "Original metrics use the same surviving row IDs. Manual edits can still bias evaluation."
        )
    except (ValueError, TypeError, np.linalg.LinAlgError):
        limits.append("Could not fit comparable baselines with these features and labels.")
    return result
