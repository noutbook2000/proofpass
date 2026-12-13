# Acceptance status

Last run on 2026-12-01 with gno, gnokey and gnodev built from gnolang/gno tag **`v1.8.0-rc.1`** (commit `fc79041f4`, the version Onyx runs) and Go 1.25.9.

"Local chain" means a fresh `gnodev` dev chain (chain ID `dev`) on the same code version. It is **not Onyx**. The Onyx deployment is recorded in [mcp-demo.md](mcp-demo.md).

| ID | Test | Result | Evidence |
|---|---|---|---|
| P01 | Create first profile | ✅ pass | `TestP01_CreateProfile`; local chain (`local-e2e-run.log`); browser E2E |
| P02 | Duplicate / unauthorized edit | ✅ pass | `TestP02_…` (also length, control and line-separator input); local chain rejects duplicates |
| P03 | Only admin registers issuers | ✅ pass | `TestP03_RegisterIssuer`; local chain rejects non-admin |
| P04 | Unknown / suspended issuer can't offer | ✅ pass | `TestP04_…` (admin can't issue either) |
| P05 | Offer → accept, only subject accepts | ✅ pass | `TestP05_…`; local chain rejects the issuer accepting; browser E2E |
| P06 | Duplicate live credential blocked | ✅ pass | `TestP06_…` (re-issue after revoke gets a new ID) |
| P07 | Cancel / decline are terminal | ✅ pass | `TestP07_CancelAndDecline` |
| P08 | Revoke: issuer only, stays visible, verify false | ✅ pass | `TestP08_Revoke`; local chain; browser E2E (revoked stamp on public profile) |
| P09 | Expiry without a transaction | ✅ pass | `TestP09_Expiry` (block time advanced, no tx) |
| P10 | Suspend issuer: verify false, history kept, restore works | ✅ pass | `TestP10_SuspendIssuer` |
| P11 | Third-party verifier realm | ✅ pass | `TestP11_ThirdPartyVerifier` (untrusted issuer, pending, suspended, revoked); local chain via `proofpass_demo.SignGuestbook`; browser E2E |
| P12 | Pagination and empty results | ✅ pass | `TestP12_Listings` (55 records, cap 50, full walk, empty pages) |
| P13 | Real Onyx transactions | ⏳ **in progress** | `proofpass` submitted to Onyx on Dec 13, 2026 and waiting for the package approver (`mcp-demo.md`). The same journey passes on a local chain with real signed txs (`local-e2e-run.log`). |
| P14 | Wallet UX: no false success, rejection and RPC errors handled | 🟡 partly verified | Browser E2E with a test stand-in for the Adena extension: a declined signature shows a message and keeps the form, success appears only after the RPC returns the committed tx, and an unreachable RPC shows a banner. **Not yet tried with the real Adena extension on Onyx.** |
| M01 | MCP read-only confirms onyx-1 | ⏳ not run | the deployment used Adena; chain ID `onyx-1` confirmed over JSON-RPC `status` |
| M02 | Local code matches on-chain path | ⏳ not verified | needs deployment |
| M03 | Offer → accept → verify → revoke on-chain evidence | ⏳ not verified | needs deployment |
| M04 | README explains MCP setup + CLI fallback | ✅ done | README, `deployment-onyx.md#gno-mcp` |

## Commands and outputs

```
$ scripts/test-all.sh
== gno lint + test: contracts/proofpass          15 tests PASS   ok
== gno lint + test: demo-verifier/proofpass_demo  1 test  PASS   ok
== web: typecheck + build                                         web build ok

$ scripts/local-e2e.sh            → "E2E OK" (full log: docs/local-e2e-run.log)
$ python3 web/e2e/ui_e2e.py       → 13/13 checks passed
```

As a sanity check that the tests catch real bugs, removing the subject check from `AcceptAttestation` made the suite fail.

Browser E2E screenshots are in `docs/screenshots/local-chain-e2e-dec3/`, taken at 1360px and 360px wide
(earlier design; the current design's screenshots in `docs/screenshots/` are from the sandbox build).
