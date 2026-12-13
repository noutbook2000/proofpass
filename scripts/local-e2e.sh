#!/usr/bin/env bash
# End-to-end ProofPass journey against a LOCAL gnodev chain (chain id "dev").
#
#   offer -> accept -> verify (demo realm) -> revoke -> verify fails
#
# Prerequisites:
#   * gnodev running locally with the three test accounts funded, e.g.
#       gnodev local -no-watch -add-account <admin>=100000000000ugnot \
#         -add-account <issuer>=100000000000ugnot -add-account <holder>=100000000000ugnot
#   * a gnokey keybase ($KEYS_HOME) holding keys named admin, issuer, holder
#     with an EMPTY password. Use throwaway test keys only, never real funds.
#
# Usage: scripts/local-e2e.sh            (defaults below)
#        NS=ppass KEYS_HOME=~/.pp-keys scripts/local-e2e.sh
#
# This script refuses to run against anything but chain id "dev" on localhost.
set -euo pipefail

NS="${NS:-ppass}"
REMOTE="${REMOTE:-127.0.0.1:26657}"
CHAINID="${CHAINID:-dev}"
KEYS_HOME="${KEYS_HOME:-$HOME/.pp-keys}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PP="gno.land/r/$NS/proofpass"
DEMO="gno.land/r/$NS/proofpass_demo"
GAS_FEE="${GAS_FEE:-10000000ugnot}"

case "$REMOTE" in 127.0.0.1:*|localhost:*) ;; *) echo "refusing: REMOTE must be local" >&2; exit 1;; esac
[ "$CHAINID" = "dev" ] || { echo "refusing: CHAINID must be dev" >&2; exit 1; }

addr() { gnokey list --home "$KEYS_HOME" | awk -v k="$1" '$2==k {print $6}'; }
ADMIN=$(addr admin); ISSUER=$(addr issuer); HOLDER=$(addr holder)
echo "admin=$ADMIN issuer=$ISSUER holder=$HOLDER"

tx() { # key, then gnokey maketx args; prints the tx hash
  local key="$1"; shift
  local out
  out=$(printf '\n' | gnokey maketx "$@" -gas-fee "$GAS_FEE" -gas-wanted 150000000 \
        -chainid "$CHAINID" -remote "$REMOTE" -home "$KEYS_HOME" -insecure-password-stdin "$key" 2>&1) || {
    echo "$out" >&2; return 1; }
  echo "$out" | awk '/TX HASH:/ {print $3}'
}
call() { local key="$1" fn="$2"; shift 2; local a=(); for x in "$@"; do a+=(-args "$x"); done
  tx "$key" call -pkgpath "$PP" -func "$fn" "${a[@]}"; }
calld() { local key="$1" fn="$2"; shift 2; local a=(); for x in "$@"; do a+=(-args "$x"); done
  tx "$key" call -pkgpath "$DEMO" -func "$fn" "${a[@]}"; }
q() { gnokey query vm/qeval -remote "$REMOTE" -data "$1" 2>&1 | sed -n 's/^data: //p'; }
expect_fail() { local label="$1"; shift
  if out=$("$@" 2>&1); then echo "UNEXPECTED SUCCESS: $label" >&2; exit 1; fi
  echo "  rejected as expected: $label -> $(echo "$out" | grep -o 'proofpass[_a-z]*: [^"]*' | head -1)"; }
step() { echo; echo "== $*"; }

# Deploy from temp copies rewritten to the chosen namespace.
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
cp -r "$ROOT/contracts/proofpass" "$TMP/pp"; cp -r "$ROOT/demo-verifier/proofpass_demo" "$TMP/demo"
rm -f "$TMP"/pp/*_test.gno "$TMP"/demo/*_test.gno
perl -pi -e "s#gno.land/r/ppass/#gno.land/r/$NS/#g" "$TMP"/pp/gnomod.toml "$TMP"/demo/gnomod.toml "$TMP"/demo/*.gno

# gnodev lazy-loads example packages; touch the dependency so addpkg can import it.
gnokey query vm/qfile -remote "$REMOTE" -data gno.land/p/nt/avl/v0 >/dev/null 2>&1 || true

step "deploy $PP (signer: admin)"
echo "  tx $(tx admin addpkg -pkgdir "$TMP/pp" -pkgpath "$PP")"
step "deploy $DEMO (signer: admin)"
echo "  tx $(tx admin addpkg -pkgdir "$TMP/demo" -pkgpath "$DEMO")"
echo "  admin on-chain: $(q "$PP.Admin()")"

step "holder creates a profile"
echo "  tx $(call holder CreateProfile "Ada Builder" "Gno developer, Kyiv")"
expect_fail "duplicate profile" call holder CreateProfile "Again" ""
step "admin registers the issuer"
echo "  tx $(call admin RegisterIssuer "$ISSUER" "Gnome Tavern Hackathon" "https://dorahacks.io/hackathon/gnome-tavern")"
expect_fail "non-admin registers issuer" call holder RegisterIssuer "$HOLDER" "Fake" ""
step "demo owner sets the trust policy"
echo "  tx $(calld admin SetPolicy "$ISSUER" "hackathon.builder")"

step "issuer offers hackathon.builder"
EVID=$(printf "demo evidence" | { sha256sum 2>/dev/null || shasum -a 256; } | cut -d" " -f1)
echo "  tx $(call issuer OfferAttestation "$HOLDER" "hackathon.builder" "Hackathon Builder" "Built and shipped ProofPass at Gnome Tavern." "$EVID" 0)"
echo "  record: $(q "$PP.GetAttestationJSON(1)")"
expect_fail "issuer accepts on holder's behalf" call issuer AcceptAttestation 1
expect_fail "demo action before acceptance" calld holder SignGuestbook "too early"

step "holder accepts"
echo "  tx $(call holder AcceptAttestation 1)"
echo "  verify: $(q "$PP.CheckCredentialJSON(\"$HOLDER\",\"$ISSUER\",\"hackathon.builder\")")"

step "demo realm grants the restricted action"
echo "  tx $(calld holder SignGuestbook "Shipped it on a local chain")"
echo "  demo: $(q "$DEMO.CanEnterJSON(\"$HOLDER\")")"

step "issuer revokes"
echo "  tx $(call issuer RevokeAttestation 1)"
echo "  verify: $(q "$PP.CheckCredentialJSON(\"$HOLDER\",\"$ISSUER\",\"hackathon.builder\")")"
expect_fail "demo action after revocation" calld holder SignGuestbook "after revoke"
echo "  demo: $(q "$DEMO.CanEnterJSON(\"$HOLDER\")")"

step "history is preserved"
echo "  holder records: $(q "$PP.ListAttestationsJSON(\"$HOLDER\",0,10)")"
echo "  stats: $(q "$PP.StatsJSON()")"
gnokey query vm/qrender -remote "$REMOTE" -data "$PP:u/$HOLDER" 2>&1 | sed -n 's/^data: //p' | head -12
echo; echo "E2E OK"
