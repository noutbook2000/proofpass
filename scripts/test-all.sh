#!/usr/bin/env bash
# Run every locally executable check: Gno lint + unit/integration tests, web typecheck + build.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
for d in contracts/proofpass demo-verifier/proofpass_demo; do
  echo "== gno lint + test: $d"
  (cd "$ROOT/$d" && gno lint . && gno test -v . 2>&1 | grep -E '^(--- (PASS|FAIL)|ok|FAIL)')
done
echo "== web: typecheck + build"
(cd "$ROOT/web" && npm run --silent build >/dev/null && echo "web build ok")
