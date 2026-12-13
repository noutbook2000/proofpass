#!/usr/bin/env bash
# Point the realms and the web app at your namespace before deploying.
#   scripts/set-namespace.sh g1youraddress...   (address namespace, nothing to register)
#   scripts/set-namespace.sh myname             (registered user/team namespace)
set -euo pipefail
NEW="${1:?usage: set-namespace.sh <namespace>}"
[[ "$NEW" =~ ^[a-z0-9_]+$ ]] || { echo "namespace must be lowercase letters, digits or _" >&2; exit 1; }
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OLD=$(sed -n 's#^module = "gno.land/r/\([^/]*\)/proofpass"#\1#p' "$ROOT/contracts/proofpass/gnomod.toml")
[ "$OLD" = "$NEW" ] && { echo "already $NEW"; exit 0; }
for f in "$ROOT"/contracts/proofpass/gnomod.toml "$ROOT"/demo-verifier/proofpass_demo/gnomod.toml "$ROOT"/demo-verifier/proofpass_demo/*.gno; do
  perl -pi -e "s#gno.land/r/$OLD/#gno.land/r/$NEW/#g" "$f"
done
ENVF="$ROOT/web/.env.local"
touch "$ENVF"; grep -v '^VITE_PP_NAMESPACE=' "$ENVF" > "$ENVF.tmp" || true; mv "$ENVF.tmp" "$ENVF"
echo "VITE_PP_NAMESPACE=$NEW" >> "$ENVF"
echo "namespace: $OLD -> $NEW (realms + web/.env.local). Rebuild the web app and re-run the tests."
