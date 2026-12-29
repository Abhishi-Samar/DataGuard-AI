import os
import subprocess
import sys
from pathlib import Path

import pytest

from scripts.local import setup


def test_private_local(tmp_path):
    folder = tmp_path / "private"
    cmd = [sys.executable, "scripts/local.py", "--setup-only", "--private-dir", str(folder)]
    subprocess.run(cmd, check=True, capture_output=True)
    token = (folder / "local.token").read_text()
    result = subprocess.run(cmd, check=True, capture_output=True, text=True)
    assert (folder / "local.sqlite").exists() and len(token) > 32 and token not in result.stdout
    assert (folder / "local.token").read_text() == token
    if os.name != "nt":
        assert not ((folder / "local.token").stat().st_mode & 0o077)
    with pytest.raises(SystemExit):
        setup(Path.cwd() / "private")
