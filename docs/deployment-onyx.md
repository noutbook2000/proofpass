# Deploying to Onyx (`onyx-1`)

Onyx uses throwaway accounts funded from the faucet. Mainnet (`gnoland-1`) holds the hackathon copy of the two realms, deployed from the same key as on Onyx (see "Mainnet" below). What has actually been deployed, with transaction hashes, is in [mcp-demo.md](mcp-demo.md).

## What Onyx does with a new package (checked Dec 8, 2026)

- Onyx runs `v1.8.1-rc.1` now (a rolling patch over `v1.8.0-rc.1`, which this code was tested on).
- **New packages are parked as "inert".** `MsgAddPackage` stores the code without running it. The
  `gpao` oracle (gnolang/gno `contribs/gpao`) watches new blocks, type-checks each parked package and,
  if it passes, sends `MsgEnablePackage`; only then does `init()` run. Under address namespaces
  there are 1000+ live user packages and about 150 parked ones, so approval does happen.
- `init()` runs with OriginCaller = **the package's creator, not the approver** (`keeper_inert.go`:
  "The origin caller is the package's creator, not the approver"), so the deployer still becomes
  the registry admin and the demo owner. The storage deposit is charged to the creator at enable.
- A package submitted under "inert" **must not carry coins** (`ErrUnspendableSend`): deploy with an
  empty send / deposit.
- `vm/qpkgmeta_json <path>` answers `absent`, `inert` (with a reason) or `live`; `vm/qinertpaths`
  lists parked paths.
- The faucet is https://faucet.gno.land ("Onyx Faucet", 100 to 300 GNOT per request, hCaptcha).

## Deploying with Adena (no gnokey)

Adena's `DoContract` signs `/vm.m_addpkg` too, so the realms can be deployed from the browser.
`web/src/screens/Deploy.tsx` is a setup page that exists only under `npm run dev` (production
builds drop it, sources and all):

1. In Adena, switch to Onyx and pick two accounts: **admin** (deploys, and is also the first
   issuer) and **holder**. A third one for a separate issuer is optional. Fund each from the faucet
   (https://faucet.gno.land → Onyx). The admin is also the mainnet key (see below), so choose it
   with that in mind.
2. `cd web && npm run dev`, open `http://localhost:5173/#/deploy` in the browser that has Adena,
   connect the admin account. The page puts both realms under the admin's address
   (`gno.land/r/<g1…>/proofpass`), whatever namespace the checkout is written for, and shows the
   account's balance and a deposit estimate.
3. Deploy `proofpass`. Onyx parks it as inert until the approver (GPAS) typechecks and enables it;
   the page polls every 6 s. The storage deposit is taken at enable time, so keep the GNOT on the
   account until then. On Dec 13 about 500 packages were parked on Onyx and half of them had waited
   more than 32 hours, so deploy early. (ProofPass was enabled about 2.7 hours after submission, the
   demo realm about 40 minutes after.)
4. When it is live: `scripts/set-namespace.sh <admin g1 address>` (rewrites gnomod.toml, the demo
   import and `VITE_PP_NAMESPACE`), restart `npm run dev`, deploy `proofpass_demo`, wait again, then
   set the demo policy (trusted issuer and kind). Adena simulates each transaction to estimate its
   fee before its approval screen.
5. The rest of the journey (register the issuer, offer, accept, guestbook, revoke) runs in the app
   itself with the right Adena account selected.

## Mainnet (`gnoland-1`), for Gnome Tavern judging

Since Dec 11, 2026 the hackathon judges only builds deployed on mainnet. The organisers sent
mainnet GNOT (50, according to participants) to the address that deployed each build on testnet, in two batches: the
second goes out by Dec 16, 13:00 UTC to builds live on testnet that pass screening by Dec 16,
01:00 UTC. Submissions close Dec 18, 01:00 UTC.

- Same chain parameters as Onyx (read Dec 13): `code_submission_policy` inert, storage
  100 ugnot a byte, transfers not restricted. RPC `https://rpc.gno.land:443`, gnoweb
  `https://gno.land`. Mainnet paths are permanent.
- Deposit estimate: code-only realms on mainnet hold 1–6× their source size, so about
  4–23 GNOT for `proofpass` (36.9 KB) and 0.5–3 GNOT for the demo. Adena shows the gas fee; the
  deposit is taken when the approver enables the package.
- Steps: the deploy page, network switched to "Gno.land mainnet" in the top bar, admin account in
  Adena. A package can be sent there only once the same path is live on Onyx.
- The journey on mainnet needs GNOT on the holder (and any other issuer) for gas; send it from the
  admin account in Adena.
- After both are live: add to the top of the BUIDL's Details on DoraHacks
  `Mainnet deployment link: https://gno.land/r/<g1…>/proofpass` and
  `Mainnet realm or package path: gno.land/r/<g1…>/proofpass`.
- Result (Dec 17, 2026): both realms deployed from the admin key and live, each enabled about an hour
  after it passed the automatic review at gpas.gno.land. The deposits taken at enable were 8.4601 GNOT
  for `proofpass` and 1.2985 GNOT for the demo, the same as on Onyx. The journey ran the same day.
  Transactions: [mcp-demo.md](mcp-demo.md#mainnet-gnoland-1).

## 0. Confirm the network

Check `https://docs.gno.land/resources/gnoland-networks/`. As of 2026-12-01 it lists Onyx as chain `onyx-1` at `https://rpc.onyx.testnets.gno.land:443`, running `v1.8.0-rc.1`.

```bash
curl -s https://rpc.onyx.testnets.gno.land:443/status | grep '"network"'   # expect "onyx-1"
```

Stop if the chain ID differs.

## 1. Test identities

Create separate keys for each role. Record only the public addresses (in `docs/mcp-demo.md`), and keep keybases and mnemonics out of Git.

```bash
gnokey add --home ~/.pp-onyx pp-admin      # deployer = registry admin = demo owner
gnokey add --home ~/.pp-onyx pp-issuer
gnokey add --home ~/.pp-onyx pp-holder
```

Fund each address from the Onyx faucet (linked from the networks page). The tokens pay transaction fees and storage deposits; ProofPass has no token and sells nothing.

## 2. Namespace

The simplest option is the admin's address namespace, which needs no registration:

```bash
scripts/set-namespace.sh <pp-admin g1 address>   # rewrites realm paths, demo import, web/.env.local
scripts/test-all.sh                               # must pass again after the rename
```

To use a named namespace, register it first (see *Users and Teams* in the Gno docs).

## 3. Simulate, then deploy (needs approval)

Before broadcasting, check: network `onyx-1`, package path, package contents (`ls contracts/proofpass` without `_test.gno` files), signer `pp-admin`, and the spending limit (`-gas-fee`, `-max-deposit`).

```bash
NS=<namespace>
STAGE=$(mktemp -d); cp -r contracts/proofpass $STAGE/pp; cp -r demo-verifier/proofpass_demo $STAGE/demo
rm $STAGE/*/*_test.gno

# dry run: -simulate only does not broadcast
gnokey maketx addpkg -pkgdir $STAGE/pp -pkgpath gno.land/r/$NS/proofpass \
  -gas-fee 10000000ugnot -gas-wanted 120000000 -simulate only \
  -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 -home ~/.pp-onyx pp-admin

# after approval: same command with -simulate test (the default), then the demo realm
```

Measured on the local chain: deploying `proofpass` used about 86.5M gas and a 7.7M ugnot storage fee, so `-gas-wanted 120000000` leaves headroom. Onyx's fees may differ, so read the simulation output.

## 4. Check the package is live

On Onyx a package may be stored as **inert**, pending approval. A deploy hash alone doesn't mean the code runs. Continue only when these succeed:

```bash
gnokey query vm/qeval_json -remote https://rpc.onyx.testnets.gno.land:443 -data "gno.land/r/$NS/proofpass.StatsJSON()"
gnokey query vm/qrender    -remote https://rpc.onyx.testnets.gno.land:443 -data "gno.land/r/$NS/proofpass:"
```

If approval is pending, follow the official process; don't work around it. If a CLA is required (`has not signed the required CLA`), read it before signing.

## 5. End-to-end on Onyx (P13, needs approval per write)

Same sequence as `scripts/local-e2e.sh`, signed by the right role each time. That script refuses non-local chains on purpose, so run these commands by hand or with gnomcp's `gno_call`, simulating each one first:

1. `pp-holder`: `CreateProfile`
2. `pp-admin`: `RegisterIssuer <issuer> "<name>" "<https url>"`
3. `pp-admin`: `proofpass_demo.SetPolicy <issuer> hackathon.builder`
4. `pp-issuer`: `OfferAttestation <holder> hackathon.builder "Hackathon Builder" "<desc>" "" 0`
5. `pp-holder`: `AcceptAttestation 1`, then read `CheckCredentialJSON`, which should be valid
6. `pp-holder`: `proofpass_demo.SignGuestbook "hello"`, which should succeed
7. `pp-issuer`: `RevokeAttestation 1`, then `CheckCredentialJSON` should return `revoked`, and `SignGuestbook` should be rejected

Record every real hash and read result in `docs/mcp-demo.md`.

## 6. Web app

```bash
cd web && npm install && npm run build      # VITE_PP_NAMESPACE comes from web/.env.local
```

Host `web/dist/` anywhere static. It's clearly labeled as an Onyx testnet app. For the wallet flow (P14), check with Adena on Onyx: decline once to confirm nothing reports success, approve and watch the confirmation steps, and switch the wallet to another network to see the mismatch warning.

## Gno MCP

`gnomcp` (https://github.com/gnoverse/gno-mcp) is a development aid; end users don't need it. It's an unaudited pre-release, so verify tool names against its `docs/tools.md` for the version you install.

1. Download the release binary for your OS from the project's releases page, verify the checksum, install it to `~/.local/bin/gnomcp`, and note the version here.
2. Register `~/.local/bin/gnomcp` as a stdio server in your MCP client, then restart the client and confirm the tools are listed.
3. `gno_profile_list`, then `gno_status` with `profile=testnet`: confirm `onyx-1`.
4. Read only: `gno_packages`, `gno_read`, `gno_render`, `gno_eval` against your deployed path.
5. Writes: `gno_addpkg` / `gno_call` with `profile=testnet`, simulating first and broadcasting only after approval. Never use the `mainnet` profile for writes.

**CLI fallback** (what this repo used): `gnokey maketx addpkg|call` for writes, and `gnokey query vm/qeval_json|vm/qrender|vm/qfile` for reads, as shown above.
