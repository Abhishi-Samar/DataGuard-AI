import re
from collections import Counter
from datetime import datetime, timezone

import numpy as np
import pandas as pd


def missing(x):
    return (
        x is None
        or (isinstance(x, str) and not x.strip())
        or (isinstance(x, float) and np.isnan(x))
    )


def number(x):
    if isinstance(x, bool):
        return None
    try:
        n = float(x)
        if np.isfinite(n) and abs(n) <= 1e30:
            return n
    except (TypeError, ValueError, OverflowError):
        pass
    return None


def timestamp(x):
    if not isinstance(x, str) or not re.match(r"^\d{4}-\d\d-\d\d", x):
        return None
    try:
        d = datetime.fromisoformat(x)
        return (d if d.tzinfo else d.replace(tzinfo=timezone.utc)).timestamp()
    except (ValueError, OverflowError, OSError):
        return None


def role(c):
    return re.sub(r"[^a-z0-9]+", "_", c.strip().lower()).strip("_")


def profile(rows):
    frame = pd.DataFrame(list(rows.values()), index=list(rows), dtype=object)
    numbers = {}
    columns = []
    for c, series in frame.items():
        observed = series[~series.map(missing)]
        freq = Counter(map(str, observed))
        amount = len(observed)
        key = role(c)
        nums = series.map(number).astype(float)
        stats = {}
        hist = []
        if not amount:
            kind = "empty"
        elif (
            re.search(r"(^|_)(id|uuid|zip|postcode|phone|sku|code)($|_)", key)
            or sum(bool(re.fullmatch(r"0\d+", x)) for x in freq) > len(freq) / 2
        ):
            kind = "identifier"
        elif nums.count() >= 0.75 * amount:
            kind = "number"
            numbers[c] = nums
            summary = {
                "min": nums.min(),
                "max": nums.max(),
                "mean": nums.mean(),
                "median": nums.median(),
                "q1": nums.quantile(0.25),
                "q3": nums.quantile(0.75),
                "std": nums.std(),
                "variance": nums.var(),
                "skewness": nums.skew(),
                "kurtosis": nums.kurt(),
            }
            stats = {k: float(v) for k, v in summary.items() if np.isfinite(v)}
            counts, edges = (
                np.histogram(nums.dropna(), bins=min(12, nums.nunique()))
                if nums.min() != nums.max()
                else ([nums.count()], [nums.min(), nums.max()])
            )
            hist = [
                dict(left=float(edges[i]), right=float(edges[i + 1]), count=int(n))
                for i, n in enumerate(counts)
            ]
        elif sum(timestamp(x) is not None for x in observed) >= amount * 0.75 or key.endswith(
            "date"
        ):
            kind = "date"
        elif len(freq) <= max(20, amount * 0.2):
            kind = "category"
        else:
            kind = "text"
        columns.append(
            dict(
                name=c,
                kind=kind,
                missing=len(frame) - amount,
                distinct=len(freq),
                stats=stats,
                histogram=hist,
                top=dict(freq.most_common(12)),
            )
        )
    numeric = pd.DataFrame(numbers, index=frame.index)
    corr = {
        k: {c: float(v) for c, v in series.items() if np.isfinite(v)}
        for k, series in numeric.corr(min_periods=3).items()
    }
    return columns, numeric, corr
