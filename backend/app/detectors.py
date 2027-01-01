"""Fitted numerical detectors. Scores increase with unusualness."""

from threading import Lock

import numpy as np
from sklearn.cluster import DBSCAN
from sklearn.ensemble import IsolationForest
from sklearn.model_selection import train_test_split
from sklearn.neighbors import LocalOutlierFactor, NearestNeighbors
from sklearn.preprocessing import StandardScaler

SEED = 42
_training = Lock()


def network(width):
    from torch import nn

    hidden = max(4, width * 2)
    return nn.Sequential(
        nn.Linear(width, hidden),
        nn.ReLU(),
        nn.Linear(hidden, max(1, width // 2)),
        nn.ReLU(),
        nn.Linear(max(1, width // 2), hidden),
        nn.ReLU(),
        nn.Linear(hidden, width),
    )


def neural_fit(train, validation, epochs=80):
    import torch

    with _training, torch.random.fork_rng(devices=[]):
        torch.manual_seed(SEED)
        net = network(train.shape[1])
        optimizer = torch.optim.Adam(net.parameters(), lr=0.01)
        x = torch.as_tensor(train, dtype=torch.float32)
        v = torch.as_tensor(validation, dtype=torch.float32)
        best = float("inf")
        for epoch in range(epochs):
            optimizer.zero_grad()
            loss = (net(x) - x).square().mean()
            loss.backward()
            optimizer.step()
            with torch.no_grad():
                current = float((net(v) - v).square().mean())
                if current < best:
                    best = current
                    state = {k: t.clone() for k, t in net.state_dict().items()}
                    best_epoch = epoch + 1
        net.load_state_dict(state)
        net.eval()
        return net, dict(
            validation_mse=best,
            epochs=epochs,
            best_epoch=best_epoch,
            train_mse=float(reconstruction(net, train).mean()),
        )


def reconstruction(net, x):
    import torch

    with torch.no_grad():
        t = torch.as_tensor(x, dtype=torch.float32)
        return (net(t) - t).square().mean(dim=1).numpy().astype(float)


def fit_detectors(train, validation, deep=False):
    neighbors = min(15, len(train) - 1)
    density = NearestNeighbors(n_neighbors=5).fit(train)
    epsilon = max(1e-6, float(np.quantile(density.kneighbors(train)[0][:, -1], 0.90)))
    clusters = DBSCAN(eps=epsilon, min_samples=5).fit(train)
    models = {
        "IsolationForest": IsolationForest(random_state=SEED, n_estimators=80, n_jobs=1).fit(train),
        "LOF": LocalOutlierFactor(n_neighbors=neighbors, novelty=True).fit(train),
    }
    if len(clusters.components_):
        models["DBSCAN"] = NearestNeighbors(n_neighbors=1).fit(clusters.components_)
    notes = {"DBSCAN": {"epsilon": epsilon, "core_count": len(clusters.components_)}}
    if deep:
        models["Autoencoder"], notes["Autoencoder"] = neural_fit(train, validation)
    return models, notes


def scores(model, name, x):
    if name == "DBSCAN":
        return model.kneighbors(x)[0][:, 0]
    if name == "Autoencoder":
        return reconstruction(model, x)
    if name == "RandomForest":
        return model.predict_proba(x)[:, 1]
    return -model.score_samples(x)


def detect(numeric, deep, *, trace=None):
    names = ["IsolationForest", "LOF", "DBSCAN", "Autoencoder"]
    usable = numeric.loc[:, (numeric.nunique() >= 4) & (numeric.isna().mean() <= 0.2)]
    usable = usable.iloc[:, :24].dropna()
    unique = usable.drop_duplicates()
    why = "Requires 80 distinct complete rows and 2 varying numeric features."
    notes = []
    flagged = {}
    fitted = {}
    if len(unique) >= 80 and unique.shape[1] >= 2:
        # Bound DBSCAN neighborhood memory even on dense tables. Score every complete row.
        sample = unique.sample(n=2400, random_state=SEED) if len(unique) > 2400 else unique
        train, val = train_test_split(sample.to_numpy(), test_size=0.25, random_state=SEED)
        scaler = StandardScaler().fit(train)
        z, v, x = map(scaler.transform, [train, val, usable.to_numpy()])
        enabled = deep and len(unique) >= 120
        if np.max(np.abs(x)) > 1e12:
            return [
                dict(
                    name=n,
                    status="skipped",
                    flagged=0,
                    metrics={},
                    note="Unsafe scaling range. Verify numeric units.",
                )
                for n in names
            ], {}
        why = "Enable deep in settings and supply 120 distinct complete numeric rows."
        if enabled:
            try:
                import torch  # noqa: F401
            except ImportError:
                enabled = False
                why = "Optional PyTorch runtime missing."
        fitted, metrics = fit_detectors(z, v, enabled)
        for name, model in fitted.items():
            threshold = (
                float(np.quantile(scores(model, name, v), 0.975))
                if name != "DBSCAN"
                else metrics[name]["epsilon"]
            )
            score = scores(model, name, x)
            if trace is not None and trace["row_id"] in usable.index:
                # Explain this exact fit only. Keep feature effects in detector score units.
                pos = usable.index.get_loc(trace["row_id"])
                row = x[pos]
                if name == "Autoencoder":
                    import torch

                    with torch.no_grad():
                        zrow = torch.as_tensor(row[None, :], dtype=torch.float32)
                        effects = (model(zrow) - zrow).square()[0].numpy() / len(row)
                    method = "Per-feature squared reconstruction error divided by feature count"
                else:
                    probes = np.repeat(row[None, :], len(row), axis=0)
                    np.fill_diagonal(probes, 0)
                    effects = score[pos] - scores(model, name, probes)
                    method = "Score change when replacing one feature by its training mean"
                trace["detectors"][name] = dict(
                    flagged=bool(score[pos] > threshold),
                    score=float(score[pos]),
                    threshold=threshold,
                    method=method,
                    feature_effects={
                        k: float(v) for k, v in zip(usable.columns, effects, strict=True)
                    },
                )
            ids = np.flatnonzero(score > threshold)
            for pos in ids:
                row = flagged.setdefault(int(usable.index[pos]), {})
                row[name] = float(score[pos])
                row[name + "_threshold"] = threshold
                # Largest standard deviation is descriptive context, not SHAP.
                index = np.abs(x[pos]).argmax()
                row["largest_abs_z_feature"] = usable.columns[index]
                row["largest_abs_z"] = float(abs(x[pos, index]))
            notes.append(
                dict(
                    name=name,
                    status="fitted",
                    flagged=len(ids),
                    metrics={
                        **metrics.get(name, {}),
                        "threshold": threshold,
                        "training_rows": len(z),
                        "validation_rows": len(v),
                        "scored_rows": len(x),
                    },
                    note="Review signal on complete rows. Includes training rows. No error labels.",
                )
            )
    for name in names:
        if name not in fitted:
            notes.append(
                dict(
                    name=name,
                    status="skipped",
                    flagged=0,
                    metrics={},
                    note=why if not fitted or name == "Autoencoder" else "No core samples.",
                )
            )
    return notes, {i: e for i, e in flagged.items() if sum(n in e for n in names) >= 2}
