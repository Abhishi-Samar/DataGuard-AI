"""Compare estimates only where observations can be hidden and scored."""

import numpy as np
from sklearn.experimental import enable_iterative_imputer  # noqa: F401
from sklearn.impute import IterativeImputer, KNNImputer
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, root_mean_squared_error
from sklearn.preprocessing import StandardScaler


def estimates(frame, column, ordered=False):
    known = frame.index[frame[column].notna()].to_numpy()
    unknown = frame.index[frame[column].isna()].to_numpy()
    if len(known) < 5 or not len(unknown):
        return {}
    rng = np.random.default_rng(42)
    held = rng.choice(known, min(100, max(1, len(known) // 5)), replace=False)

    def predict(hidden):
        series = frame[column].copy()
        series.loc[hidden] = np.nan
        methods = {
            name: np.repeat(val, len(hidden))
            for name, val in [("median", series.median()), ("mean", series.mean())]
        }
        if ordered:
            methods["linear_interpolation"] = (
                series.interpolate(limit_area="inside").loc[hidden].to_numpy()
            )
        others = [
            c for c in frame if c != column and frame[c].count() >= 10 and frame[c].nunique() > 1
        ][:7]
        if len(known) >= 20 and others and len(frame) <= 1500:
            mat = frame[[column, *others]].copy()
            mat[column] = series
            scale = StandardScaler()
            x = scale.fit_transform(mat)
            ids = mat.index.get_indexer(hidden)
            for name, method in [
                ("knn", KNNImputer(n_neighbors=5)),
                ("iterative", IterativeImputer(random_state=42, max_iter=8, tol=0.01)),
            ]:
                methods[name] = method.fit_transform(x)[ids, 0] * scale.scale_[0] + scale.mean_[0]
            train = np.isfinite(x[:, 0])
            regressors = np.nan_to_num(x[:, 1:])
            model = Ridge(alpha=1).fit(regressors[train], x[train, 0])
            methods["ridge"] = model.predict(regressors[ids]) * scale.scale_[0] + scale.mean_[0]
        return methods

    benchmark = predict(held)
    result = predict(unknown)
    truth = frame.loc[held, column].to_numpy()
    metrics = {
        name: dict(
            mae=float(mean_absolute_error(truth, values)),
            rmse=float(root_mean_squared_error(truth, values)),
            masked=len(held),
        )
        for name, values in benchmark.items()
        if np.isfinite(values).all()
    }
    return {
        int(i): [
            dict(
                method=name,
                value=float(result[name][j]),
                kind="estimate",
                metrics=metrics[name],
                explanation="Ranked by masked MAE on this column. May bias relationships. Keep missing if unknown.",
            )
            for name in sorted(metrics, key=lambda m: metrics[m]["mae"])
            if np.isfinite(result[name][j]) and abs(result[name][j]) <= 1e30
        ]
        for j, i in enumerate(unknown)
    }
