import numpy as np
import pandas as pd
import pytest
from app.detectors import detect, network, neural_fit, reconstruction
from app.impute import estimates

from training.corrupt import orders


def test_detection():
    frame = pd.DataFrame(np.random.default_rng(4).normal(size=(150, 3)), columns=list("xyz"))
    frame.loc[150] = [100, 90, 80]
    models, flags = detect(frame, False)
    assert 150 in flags and len(models) == 4
    assert not detect(frame.head(10), False)[1]
    frame.loc[3, "x"] = np.nan
    options = estimates(frame, "x")[3]
    assert len(options) == 5 and options[0]["metrics"]["mae"] <= options[-1]["metrics"]["mae"]


def test_autoencoder(tmp_path):
    torch = pytest.importorskip("torch")
    data = np.random.default_rng(5).normal(size=(100, 4))
    model, metrics = neural_fit(data[:80], data[80:], epochs=10)
    path = tmp_path / "weights.pt"
    torch.save(model.state_dict(), path)
    loaded = network(4)
    loaded.load_state_dict(torch.load(path, weights_only=True))
    assert metrics["validation_mse"] > 0
    np.testing.assert_allclose(reconstruction(model, data), reconstruction(loaded, data))


def test_corrupt():
    clean, dirty, labels = orders()
    assert len(dirty) == 105 and len(labels.kind.unique()) == 7 and not clean.isna().any().any()


def test_native_neural_evidence():
    pytest.importorskip("torch")
    frame = pd.DataFrame(np.random.default_rng(42).normal(size=(125, 4)), columns=list("abcd"))
    trace = dict(row_id=5, detectors={})
    detect(frame, True, trace=trace)
    neural = trace["detectors"]["Autoencoder"]
    assert sum(neural["feature_effects"].values()) == pytest.approx(neural["score"], rel=1e-5)
    assert neural["flagged"] == (neural["score"] > neural["threshold"])


def test_v2_corruptions_and_metrics():
    from training.evaluate_v2 import inject, metrics

    original = np.arange(1, 201, dtype=float).reshape(50, 4)
    for kind in ("donor", "decimal"):
        dirty, y = inject(original, 103, kind)
        assert y.sum() == 11
        np.testing.assert_array_equal((dirty != original).sum(axis=1), y)
        np.testing.assert_array_equal(dirty, inject(original, 103, kind)[0])
    result = metrics([0, 0, 1, 1], [1, 0, 1, 0])
    assert result["f1"] == result["false_positive_rate"] == 0.5
