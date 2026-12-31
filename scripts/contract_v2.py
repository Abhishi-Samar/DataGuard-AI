"""Generate v2 separately so v1 consumers and golden-file checks are preserved."""

import json
import sys
from pathlib import Path

from openapi_spec_validator import validate

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "backend"))
from app.v2.api import create_v2  # noqa: E402

schema = create_v2(None).openapi()
validate(schema)
path = root / "contracts" / "openapi-v2.json"
data = json.dumps(schema, indent=2, sort_keys=True) + "\n"
if "--check" in sys.argv:
    if path.read_text(encoding="utf-8") != data:
        raise SystemExit("Coordinate the v2 change before regenerating the published schema.")
else:
    path.write_text(data, encoding="utf-8")
print("Validated", sum(len(p) for p in schema["paths"].values()), "v2 operations")
