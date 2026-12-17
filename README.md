# ProofPass

[![CI](https://github.com/noutbook2000/proofpass/actions/workflows/ci.yml/badge.svg)](https://github.com/noutbook2000/proofpass/actions/workflows/ci.yml)

A composable on-chain credential protocol for Gno.land. Communities issue non-transferable credentials, holders accept them into a public passport, and other realms gate actions on verified achievements.

## For judges, in one minute

| | |
|---|---|
| **Demo video** (82 s): the whole journey on mainnet, every transaction shown | https://youtu.be/lUBY5dBecTQ |
| **Sandbox walkthrough** (78 s) | https://youtu.be/JV_gX0oUcVk |
| **Live app** on Gno.land mainnet, every write signed in Adena | https://proofpass-ten.vercel.app |
| **No wallet?** The same app simulated in your browser, with a guided tour | https://proofpass-ten.vercel.app/sandbox/ |
| **Mainnet realms** | [`gno.land/r/g1s0…ga733/proofpass`](https://gno.land/r/g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733/proofpass) and [`…/proofpass_demo`](https://gno.land/r/g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733/proofpass_demo) |
| **Every transaction hash**: the journey on mainnet and on the Onyx testnet | [docs/mcp-demo.md](docs/mcp-demo.md#mainnet-gnoland-1) |
| **Code to read first** | [`proofpass.gno`](contracts/proofpass/proofpass.gno) (writes), [`read.gno`](contracts/proofpass/read.gno) (`CheckCredential`), [`demo.gno`](demo-verifier/proofpass_demo/demo.gno) (a realm that uses it) |

What makes it different:

- **One call gates any realm.** `proofpass.HasValidCredential(addr, issuer, kind)` is all another realm needs. `proofpass_demo` is a separate realm that does exactly that for its guestbook.
- **The holder decides.** An issuer can only offer. Nothing lands in a passport until its holder accepts it.
- **Revocation works everywhere at once.** Validity is computed on every read (status, expiry, issuer suspension), so there is nothing to sync and no stale copy to clean up.
- **Contracts can take part.** A realm calling ProofPass acts as itself, so a DAO realm can issue or hold credentials.
- **No backend.** The web app reads over RPC and asks Adena to sign. Every rule is enforced in the realm, and gnoweb shows a native view through `Render`.

```mermaid
sequenceDiagram
    participant I as Issuer
    participant R as proofpass (registry)
    participant H as Holder
    participant D as Another realm (proofpass_demo)
    I->>R: OfferAttestation(holder, "hackathon.builder")
    H->>R: AcceptAttestation(id)
    H->>D: SignGuestbook("gm")
    D->>R: CheckCredential(holder, issuer, kind)
    R-->>D: valid, so the entry is written
    I->>R: RevokeAttestation(id)
    H->>D: SignGuestbook again
    D->>R: CheckCredential(holder, issuer, kind)
    R-->>D: revoked, so it refuses
```

> **Status: MVP for the Gnome Tavern hackathon.** It has been tested on a local `gnodev` chain built from the exact code Onyx runs (`v1.8.0-rc.1`, commit `fc79041f4`). **Onyx:** both realms are live, the [registry](https://onyx.testnets.gno.land/r/g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733/proofpass) and the [demo guestbook](https://onyx.testnets.gno.land/r/g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733/proofpass_demo), and the full journey ran there on Dec 14, 2026 with the Adena extension: register an issuer, create a passport, offer, accept, sign the guestbook, revoke, and the guestbook refuses. Every transaction is in [docs/mcp-demo.md](docs/mcp-demo.md). **Mainnet:** both realms are live, the [registry](https://gno.land/r/g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733/proofpass) and the [guestbook](https://gno.land/r/g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733/proofpass_demo), deployed on Dec 17, 2026 from the same key and the same code. The journey ran there the same day (register an issuer, create a passport, offer, accept, sign the guestbook), and the credential stays valid. Every transaction is in [docs/mcp-demo.md](docs/mcp-demo.md#mainnet-gnoland-1). Deployment steps: [docs/deployment-onyx.md](docs/deployment-onyx.md).

**Live app: https://proofpass-ten.vercel.app**, reading and writing the deployed realms on Gno.land mainnet
(Onyx testnet is in the network picker); every write is signed in the Adena extension.

**Try it without a wallet: https://proofpass-ten.vercel.app/sandbox/**. This is the sandbox build: the realm is
simulated in your browser, so it needs no wallet or tokens and writes nothing on-chain. "Take the
tour" walks the whole journey (create a passport, offer, stamp, verify, revoke, verify again), and
"Act as" switches between the admin, the issuer and the holder.

```
contracts/proofpass/            gno.land/r/<ns>/proofpass       — protocol realm + tests (P01–P10, P12)
demo-verifier/proofpass_demo/   gno.land/r/<ns>/proofpass_demo  — third-party gate + test (P11)
web/                            React dApp (Adena wallet, JSON-RPC reads, no backend)
web/e2e/ui_e2e.py               browser journey against a local chain (P13 local, P14)
scripts/                        local-e2e.sh, test-all.sh, set-namespace.sh
docs/                           api, architecture & trust model, Onyx and mainnet deployment, acceptance status
```

## What it does

1. A holder connects a wallet and creates a passport: a display name and a short bio, both public.
2. The registry admin (the deployer) admits an issuer, such as a hackathon organizer.
3. The issuer offers a credential, for example `hackathon.builder`, with a public description and optionally a SHA-256 evidence hash.
4. The holder accepts it. It becomes `Active` and shows on the passport as a stamp.
5. `proofpass_demo`, a separate realm, calls `proofpass.CheckCredential` and lets valid holders sign its guestbook.
6. The issuer revokes the credential. The record stays visible as `Revoked`, and the demo realm refuses the holder.

Validity is computed at read time: a credential is valid only if it is `Active`, not expired, and its issuer is currently admitted. See [docs/architecture.md](docs/architecture.md) for the trust model and its limits.

## Screenshots

From the sandbox build (seeded demo data, nothing on-chain). More in [docs/screenshots](docs/screenshots/).

| Landing | Passport | Verify |
|---|---|---|
| ![Landing](docs/screenshots/01-landing.jpg) | ![Passport with its marks and filters](docs/screenshots/02-passport.jpg) | ![Verify: a valid credential and the demo realm's guestbook](docs/screenshots/05-verify.jpg) |

## Requirements

| Tool | Version used | Notes |
|---|---|---|
| `gno`, `gnokey`, `gnodev` | built from gnolang/gno tag `v1.8.0-rc.1` | the version Onyx runs (see `misc/deployments/onyx.gno.land/UPGRADES.md`) |
| Go | 1.25.9 | required by that gno tag |
| Node.js | 22 | web app |
| Python 3 + Playwright | 1.63 | only for the browser E2E test |

```bash
git clone --depth 1 --branch v1.8.0-rc.1 https://github.com/gnolang/gno && cd gno && make install
```

## Run the tests

```bash
scripts/test-all.sh        # gno lint + gno test for both realms, then web typecheck + build
```

Results from the latest run are in [docs/acceptance.md](docs/acceptance.md): 15 realm tests and 1 demo realm test pass, the local chain journey passes, and the browser E2E passes 13/13 checks.

## Run it locally

```bash
# 1. three throwaway keys with an empty password: admin, issuer, holder
for r in admin issuer holder; do gnokey add --home ~/.pp-keys $r; done

# 2. a local chain with them funded
gnodev local -no-watch -empty-blocks=true \
  -add-account <admin-addr>=100000000000ugnot \
  -add-account <issuer-addr>=100000000000ugnot \
  -add-account <holder-addr>=100000000000ugnot

# 3. deploy and run the whole journey from the CLI (deploy, offer, accept, verify, revoke)
KEYS_HOME=~/.pp-keys scripts/local-e2e.sh

# 4. the web app against the local chain
cd web && npm install && VITE_PP_DEFAULT_NETWORK=local npm run dev
```

gnoweb serves the native view at `http://127.0.0.1:8888/r/ppass/proofpass`. The `Render` paths are `u/<addr>`, `a/<id>`, `issuers`, `i/<addr>` and `verify/<subject>/<issuer>/<kind>`.

## Deploy to Onyx and mainnet

See [docs/deployment-onyx.md](docs/deployment-onyx.md). With Adena: `cd web && npm run dev`, open `http://localhost:5173/#/deploy`, connect the account that will own the realms, and deploy both packages under its address (`gno.land/r/<g1…>/proofpass`). New packages wait for an approver before they go live. Then `scripts/set-namespace.sh <that g1 address>` so the repo and the app read the same paths, and record the real hashes in [docs/mcp-demo.md](docs/mcp-demo.md). Mainnet (`gnoland-1`) uses the same page and key once the path is live on Onyx. With gnokey: `scripts/set-namespace.sh`, the tests, then `addpkg` (simulate first).

## Using ProofPass from your realm

```go
import "gno.land/r/<ns>/proofpass"

func Enter(cur realm) {
	caller := cur.Previous().Address()
	if !proofpass.HasValidCredential(caller, trustedIssuer, "hackathon.builder") {
		panic("valid hackathon.builder credential required")
	}
	// ...
}
```

`CheckCredential` returns the reason as well (`revoked`, `expired`, `issuer_suspended`, ...). The full API is in [docs/api.md](docs/api.md).

## Gno MCP

`gnomcp` is an optional developer tool. It isn't needed to build, test or use ProofPass. Setup, and the CLI commands to use when MCP isn't available, are in [docs/deployment-onyx.md](docs/deployment-onyx.md#gno-mcp).

## License

MIT
