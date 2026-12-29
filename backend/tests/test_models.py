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
