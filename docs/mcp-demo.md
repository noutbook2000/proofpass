# Onyx deployment record

**Status: `proofpass` submitted to Onyx on Dec 13, 2026 and parked (inert) until an approver enables it; the demo realm is not deployed yet.** Fill this in only with real, confirmed results. Leave a row empty rather than guessing, and never paste simulated output as a broadcast.

| Item | Value |
|---|---|
| Date (UTC) | 2026-12-13 19:17:40 (block 1837320) |
| gnomcp version (or "CLI fallback") | neither: Adena, from the dev-only page `web/src/screens/Deploy.tsx` |
| gno / gnokey version | not used (chain runs v1.8.1-rc.1) |
| Chain ID confirmed via `status` | `onyx-1` |
| ProofPass realm path | `gno.land/r/g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733/proofpass` |
| Demo realm path | `gno.land/r/g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733/proofpass_demo` |
| Package status (live / inert) | proofpass: inert, "waiting for a package approver to enable it" (Dec 13, 19:30 UTC) |
| Source commit deployed | uncommitted working tree on `design/motion-awwwards` (on top of `5c11ec9`); all 7 non-test files of `contracts/proofpass` checked byte-for-byte inside the tx |

## Test identities (public addresses only)

| Role | Address |
|---|---|
| admin / deployer / demo owner | `g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733` |
| issuer | |
| holder | |

## Transactions

| Step | Signer | Function | Tx hash | Height | Read result after |
|---|---|---|---|---|---|
| Deploy proofpass | admin | addpkg | `1FB6235FF48D4153665234A60D3FA7558954F2F85B692202B730943B455A76F7` | 1837320 | parked (inert); gas used 50,761,427 |
| Deploy demo | admin | addpkg | | | `PolicyJSON` → |
| Create profile | holder | CreateProfile | | | `GetProfileJSON` → |
| Register issuer | admin | RegisterIssuer | | | `GetIssuerJSON` → |
| Set demo policy | admin | SetPolicy | | | |
| Offer | issuer | OfferAttestation | | | `GetAttestationJSON(1)` → Pending |
| Accept | holder | AcceptAttestation | | | `CheckCredentialJSON` → valid |
| Demo action | holder | SignGuestbook | | | `CanEnterJSON` → allowed |
| Revoke | issuer | RevokeAttestation | | | `CheckCredentialJSON` → revoked |
| Demo action after revoke | holder | SignGuestbook | (rejected) | | error text: |

## Links

- gnoweb (once live): `https://onyx.testnets.gno.land/r/g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733/proofpass`
- Passport: `https://onyx.testnets.gno.land/r/g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733/proofpass:u/<holder>`

## Mainnet (`gnoland-1`)

Same key as the Onyx admin. Fill in only with confirmed results.

| Item | Value |
|---|---|
| Date (UTC) | |
| ProofPass realm path | `gno.land/r/<g1…>/proofpass` |
| Demo realm path | `gno.land/r/<g1…>/proofpass_demo` |
| Deploy proofpass: tx hash / height | |
| Deploy demo: tx hash / height | |
| Package status (live / inert) | |
| Storage deposit locked (`vm/qstorage`) | |
| gnoweb | `https://gno.land/r/<g1…>/proofpass` |
