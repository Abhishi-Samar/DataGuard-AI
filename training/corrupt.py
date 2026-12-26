"""Deterministic fixtures, with clean source and row-level injected labels kept separate."""

import numpy as np
import pandas as pd


def spike(x, seed, fraction=0.22, scale=4):
    rng = np.random.default_rng(seed)
    dirty = x.copy()
    y = np.zeros(len(x), dtype=int)
    for row in rng.choice(len(x), max(1, round(fraction * len(x))), replace=False):
        idx = rng.choice(x.shape[1], 2, replace=False)
        dirty[row, idx] += rng.choice([-1, 1], size=2) * rng.uniform(0.55, 1.45, 2) * scale
        y[row] = 1
    return dirty, y


def orders(n=100, seed=42, rate=0.05):
    if not 0 < rate <= 0.15 or n < 20:
        raise ValueError("Use at least 20 rows and rate in (0, .15]")
    rng = np.random.default_rng(seed)
    clean = pd.DataFrame(
        {
            "order_id": np.arange(1, n + 1),
            "city": rng.choice(["Jaipur", "Udaipur", "Banswara"], n),
            "quantity": rng.integers(1, 9, n),
            "price": rng.integers(20, 500, n),
            "status": rng.choice(["paid", "pending"], n),
        }
    )
    clean["total"] = clean.quantity * clean.price
    dirty = clean.astype(object).copy()
    labels = []
    for rows, (kind, col, func) in zip(
        np.array_split(rng.permutation(n)[: max(1, int(n * rate)) * 6], 6),
        [
            ("missing", "price", lambda x: None),
            ("typo", "city", lambda x: x[:-1] + "z"),
            ("spike", "price", lambda x: x * 100),
            ("category", "status", lambda x: "unknown"),
            ("format", "city", lambda x: " " + x.upper() + " "),
            ("constraint", "total", lambda x: x + 37),
        ],
        strict=True,
    ):
        for i in rows:
            dirty.at[i, col] = func(clean.at[i, col])
            labels.append((int(i) + 1, col, kind))
    for i in rng.choice(n, max(1, int(n * rate)), replace=False):
        dirty.loc[len(dirty)] = dirty.loc[i]
        labels.append((len(dirty), "*", "duplicate"))
    return clean, dirty, pd.DataFrame(labels, columns=["row_id", "column", "kind"])
