"""Print the API's OpenAPI schema as JSON, without serving it.

api.py keeps the docs and /openapi.json disabled in production (a security
invariant in CLAUDE.md). The schema is still useful at build time: the
frontend's types are generated from it (web: npm run types:api), so this
builds it offline from the same app object.
"""

import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
# Service modules create boto3 handles at import; they need a region, not AWS.
os.environ.setdefault("AWS_DEFAULT_REGION", "us-east-1")

from api import app

json.dump(app.openapi(), sys.stdout, indent=2, sort_keys=True)
sys.stdout.write("\n")
