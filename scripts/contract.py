"""Run from the repo root. Use --check for CI."""

import json
import sys
from pathlib import Path

from openapi_spec_validator import validate

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.api import create_api  # noqa: E402

spec = create_api(None).openapi()
validate(spec)
filename = Path("contracts/openapi.json")
encoded = json.dumps(spec, indent=2, sort_keys=True) + "\n"
if "--check" in sys.argv:
    if filename.read_text() != encoded:
        raise SystemExit("API changed. Coordinate and regenerate the contract.")
else:
    filename.write_text(encoded)
print("Validated", sum(len(p) for p in spec["paths"].values()), "operations")
