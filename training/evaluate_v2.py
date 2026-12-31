"""Out-of-fold, row-level stress tests. Nothing is trained on user data."""

import json
from pathlib import Path

import numpy as np
from app.detectors import SEED, fit_detectors, scores
from sklearn.datasets import load_wine
from sklearn.metrics import (
    average_precision_score,
    confusion_matrix,
    precision_recall_fscore_support,
)
from sklearn.model_selection import StratifiedKFold, train_test_split
from sklearn.preprocessing import StandardScaler

from training.corrupt import spike


def inject(test, seed, kind):
    """Unit shifts and single-field donor substitutions with a guaranteed change."""
    rng = np.random.default_rng(seed)
    dirty = test.copy()
    truth = np.zeros(len(test), dtype=int)
    for i in rng.choice(len(test), round(0.22 * len(test)), replace=False):
        j = rng.integers(test.shape[1])
        if kind == "decimal":
            dirty[i, j] *= rng.choice([0.1, 10.0])
        elif kind == "donor":
            pool = test[test[:, j] != test[i, j], j]
            dirty[i, j] = rng.choice(pool)
        else:
            raise ValueError("Unsupported stress test")
        truth[i] = 1
    assert np.array_equal((test != dirty).any(axis=1), truth)
    return dirty, truth


def metrics(y, pred):
    tn, fp, fn, tp = confusion_matrix(y, pred, labels=[0, 1]).ravel().tolist()
    precision, recall, f1, _ = precision_recall_fscore_support(
        y, pred, average="binary", zero_division=0
    )
    return dict(
        tn=tn,
        fp=fp,
        fn=fn,
        tp=tp,
        precision=float(precision),
        recall=float(recall),
        f1=float(f1),
        false_positive_rate=fp / (fp + tn),
    )


def run(deep=True):
    data = load_wine()
    splits = StratifiedKFold(n_splits=5, shuffle=True, random_state=SEED)
    collected = {k: {} for k in ["spike", "decimal", "donor"]}
    folds = []
    for fold, (dev, test) in enumerate(splits.split(data.data, data.target)):
        train, val = train_test_split(
            dev, test_size=0.25, stratify=data.target[dev], random_state=SEED + fold
        )
        scaler = StandardScaler().fit(data.data[train])
        x, v, z = [scaler.transform(data.data[i]) for i in (train, val, test)]
        detectors, notes = fit_detectors(x, v, deep)
        thresholds = {
            k: notes[k]["epsilon"] if k == "DBSCAN" else float(np.quantile(scores(m, k, v), 0.975))
            for k, m in detectors.items()
        }
        thresholds.update(Z=3.0, MAD=3.5, IQR=1.5)
        folds.append(
            dict(train=len(train), validation=len(val), test=len(test), thresholds=thresholds)
        )
        q1, mid, q3 = np.quantile(x, [0.25, 0.5, 0.75], axis=0)
        for kind, bucket in collected.items():
            seed = 103 + fold
            if kind == "spike":
                dirty, y = spike(z, seed, scale=3.5)
            else:
                raw, y = inject(data.data[test], seed, kind)
                dirty = scaler.transform(raw)
            values = {k: scores(m, k, dirty) for k, m in detectors.items()}
            values["Z"] = np.abs(dirty).max(axis=1)
            values["MAD"] = (
                0.67449 * abs(dirty - mid) / np.maximum(1e-12, np.median(abs(x - mid), axis=0))
            ).max(axis=1)
            values["IQR"] = (np.maximum(dirty - q3, q1 - dirty) / np.maximum(1e-12, q3 - q1)).max(
                axis=1
            )
            votes = np.sum([values[k] > thresholds[k] for k in detectors], axis=0)
            for name, score in {**values, "Hybrid": votes}.items():
                pred = score > thresholds.get(name, 1.5)
                bucket.setdefault(name, []).append(
                    (y, pred, float(average_precision_score(y, score)))
                )
    report = {}
    for kind, models in collected.items():
        report[kind] = {}
        for name, fits in models.items():
            truths, preds, aps = zip(*fits, strict=True)
            report[kind][name] = metrics(np.concatenate(truths), np.concatenate(preds)) | {
                "mean_fold_ap": float(np.mean(aps))
            }
    return dict(
        source="UCI Wine via sklearn.datasets.load_wine",
        seed=SEED,
        deep=deep,
        folds=folds,
        results=report,
    )


if __name__ == "__main__":
    out = Path("evaluation/v2.json")
    out.write_text(json.dumps(run(), indent=2, allow_nan=False) + "\n", encoding="utf-8")
    print(out)
