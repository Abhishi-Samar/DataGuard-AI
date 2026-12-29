"""Train offline on UCI Wine and score independently corrupted held-out rows."""

import argparse
import json
import os
from pathlib import Path
from time import perf_counter

import joblib
import numpy as np
import pandas as pd
import shap
import torch
from app.detectors import SEED, fit_detectors, scores
from app.impute import estimates
from sklearn.datasets import load_wine
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import (
    auc,
    average_precision_score,
    confusion_matrix,
    f1_score,
    precision_recall_curve,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler

from training.corrupt import orders, spike

DEFAULT_OUTPUT = Path.home() / ".dataguard-ai" / "models"


def benchmark(folder=DEFAULT_OUTPUT):
    folder = folder.resolve()
    if any((p / ".git").exists() for p in (folder, *folder.parents)):
        raise ValueError("Choose a model directory outside your Git checkout")
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    wine = load_wine()
    assert len(np.unique(wine.data, axis=0)) == len(wine.data)
    train, rest, _, labels = train_test_split(
        wine.data, wine.target, test_size=0.4, stratify=wine.target, random_state=SEED
    )
    val, test = train_test_split(rest, test_size=0.5, stratify=labels, random_state=43)
    scaler = StandardScaler().fit(train)
    x, v, t = map(scaler.transform, [train, val, test])
    models, notes = fit_detectors(x, v, True)
    labeled, y = spike(x, 102, scale=4)
    models["RandomForest"] = RandomForestClassifier(
        n_estimators=120, random_state=SEED, class_weight="balanced"
    ).fit(labeled, y)
    dirty, truth = spike(t, 103, scale=3.5)
    result = dict(
        seed=SEED,
        source="UCI Wine",
        label_source="Injected spikes in two standardized measurements per selected row",
        train=len(x),
        validation=len(v),
        test=len(t),
        injected=int(truth.sum()),
        models={},
        details=notes,
    )
    q1, q3 = np.quantile(x, [0.25, 0.75], axis=0)
    median = np.median(x, axis=0)
    funcs = {
        "Z": lambda a: np.max(abs(a), axis=1),
        "MAD": lambda a: np.max(
            0.67449 * abs(a - median) / np.median(abs(x - median), axis=0), axis=1
        ),
        "IQR": lambda a: np.max(np.maximum(a - q3, q1 - a) / (q3 - q1), axis=1),
    }
    thresholds = {
        "Z": 3.0,
        "MAD": 3.5,
        "IQR": 1.5,
        "RandomForest": 0.5,
        "DBSCAN": notes["DBSCAN"]["epsilon"],
    }
    for name, model in models.items():
        funcs[name] = lambda a, m=model, n=name: scores(m, n, a)
    votes = []
    for name, fn in funcs.items():
        threshold = thresholds.get(name)
        if threshold is None:
            threshold = float(np.quantile(fn(v), 0.975))
        start = perf_counter()
        s = fn(dirty)
        elapsed = 1000 * (perf_counter() - start)
        pred = s > threshold
        if name in ["IsolationForest", "LOF", "DBSCAN", "Autoencoder"]:
            votes.append(pred)
        result["models"][name] = evaluate(truth, pred, s, threshold, elapsed)
    start = perf_counter()
    count = np.sum(votes, axis=0)
    result["models"]["Hybrid"] = evaluate(
        truth,
        count >= 2,
        count,
        1.5,
        1000 * (perf_counter() - start)
        + sum(
            result["models"][k]["batch_ms"]
            for k in ["IsolationForest", "LOF", "DBSCAN", "Autoencoder"]
        ),
    )
    effects = shap.TreeExplainer(models["RandomForest"]).shap_values(dirty)
    result["mean_abs_shap_positive_class"] = dict(
        zip(wine.feature_names, np.abs(effects[:, :, 1]).mean(axis=0).tolist(), strict=True)
    )
    masked = pd.DataFrame(train, columns=wine.feature_names)
    masked.loc[0, "alcohol"] = np.nan
    result["imputation_alcohol"] = {
        item["method"]: item["metrics"] for item in estimates(masked, "alcohol")[0]
    }
    torch.save(models.pop("Autoencoder").state_dict(), folder / "autoencoder.pt")
    joblib.dump(
        dict(
            models=models,
            scaler=scaler,
            features=wine.feature_names,
            thresholds={n: m["threshold"] for n, m in result["models"].items()},
        ),
        folder / "detectors.joblib",
    )
    for name, frame in zip(["clean", "corrupted", "labels"], orders(), strict=True):
        frame.to_csv(folder / (name + ".csv"), index=False)
    output = Path("evaluation/wine.json")
    output.parent.mkdir(exist_ok=True)
    output.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
    print(output)
    for k, m in result["models"].items():
        print(k, round(m["f1"], 3), m["confusion_matrix"])
    return result


def evaluate(y, pred, s, threshold, elapsed):
    precision, recall, _ = precision_recall_curve(y, s)
    return dict(
        threshold=threshold,
        confusion_matrix=confusion_matrix(y, pred, labels=[0, 1]).tolist(),
        precision=float(precision_score(y, pred, zero_division=0)),
        recall=float(recall_score(y, pred)),
        f1=float(f1_score(y, pred)),
        roc_auc=float(roc_auc_score(y, s)),
        pr_auc=float(auc(recall, precision)),
        average_precision=float(average_precision_score(y, s)),
        batch_ms=elapsed,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()
    os.umask(0o077)
    benchmark(args.output)
