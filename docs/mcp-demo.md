# Deployment record: Onyx and mainnet

**Status: both realms are live on Onyx since Dec 13, 2026, and the full journey ran there on Dec 14 with the Adena browser extension (every transaction below, each checked on chain). On mainnet both realms are live since Dec 17, 2026, and the journey ran there too (table at the end).** Fill this in only with real, confirmed results. Leave a row empty rather than guessing, and never paste simulated output as a broadcast.

| Item | Value |
|---|---|
| Date (UTC) | deploy 2026-12-13 19:17:40 (block 1837320); journey 2026-12-14 15:46–16:03 (blocks 1857861–1858141) |
| gnomcp version (or "CLI fallback") | neither: Adena, from the dev-only page `web/src/screens/Deploy.tsx` |
| gno / gnokey version | not used (chain runs v1.8.1-rc.1) |
| Chain ID confirmed via `status` | `onyx-1` |
| ProofPass realm path | `gno.land/r/g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733/proofpass` |
| Demo realm path | `gno.land/r/g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733/proofpass_demo` |
| Package status (live / inert) | proofpass: live (checked Dec 13, 22:01 UTC, about 2.7 h after submission); `Admin()` returns the admin address; storage deposit charged at enable: 8.4601 GNOT (admin balance 269.942801 → 261.482701 GNOT). proofpass_demo: live (Dec 13, 23:08 UTC, about 40 min after submission); deposit 1.2985 GNOT |
| Source commit deployed | the contract files of `main` (`79bfec6`). Checked twice: byte-for-byte inside each addpkg tx, and on Dec 14 by reading every file back with `vm/qfile`. The only difference is the `[addpkg]` block the chain appends to `gnomod.toml` (creator, height, max_deposit) |

## Test identities (public addresses only)

| Role | Address |
|---|---|
| admin / deployer / demo owner | `g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733` |
| issuer (the admin, registered as "ProofPass Demo Issuer") | `g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733` |
| holder | `g1nfgmhfnq9whf7c30vkuswjhqtqnsvmgzgcm4es` |

## Transactions

| Step | Signer | Function | Tx hash | Height | Read result after |
|---|---|---|---|---|---|
| Deploy proofpass | admin | addpkg | `1FB6235FF48D4153665234A60D3FA7558954F2F85B692202B730943B455A76F7` | 1837320 | enabled Dec 13 (~22:00 UTC); gas used 50,761,427 |
| Deploy demo | admin | addpkg | `BAB85EFA84D01F14BCFD4D338F942033BA5DE53D79BD3F697B8831609ED71501` | 1840509 | enabled Dec 13 (~23:08 UTC); deposit 1.2985 GNOT; gas used 8,666,699; both files byte-for-byte in the tx |
| Create profile | holder | CreateProfile | `CCEC38CF14B67673BE19EBF0E74B41BCCCAFA695AED8529D959BDA1B51CF9389` | 1858007 | `GetProfileJSON` → "Demo Holder" |
| Register issuer | admin | RegisterIssuer | `DB77550030EE6C78F5FB6AAB8DFB105857AB90FC7ABB98922E43BD04DCF4E03A` | 1857937 | `GetIssuerJSON` → "ProofPass Demo Issuer", active, issued 0 |
| Set demo policy | admin | SetPolicy | `86C7FDA8609A8DC84AF71EABE392CAD66AC00458438AC99D3C3D3645BC221E51` | 1857861 | `PolicyJSON` → issuer = admin, kind `hackathon.builder`, 0 entries |
| Offer | issuer | OfferAttestation | `123426800AC39BFB3C67CC6E785C020AFCE098B4A06B9528A2AB3D5F0F6F316D` | 1858043 | `GetAttestationJSON(1)` → Pending; `CheckCredentialJSON` → valid: false, reason `pending` |
| Accept | holder | AcceptAttestation | `9E7A18649270CF33E692D426BB439BA6B3F8BA165D784A866880F695B6CD5424` | 1858092 | `CheckCredentialJSON` → valid (Active); demo `CanEnterJSON` → allowed, record 1 |
| Demo action | holder | SignGuestbook | `C3FB6CFE29DE3304F4AF5978D981AE451F25BC6F7969E957D98DB5C9A67EB7D2` | 1858115 | `CanEnterJSON` → allowed; `PolicyJSON` → 1 entry; Render lists it with record #1 |
| Revoke | issuer | RevokeAttestation | `97ED11BC47E08405FDF3261D68BCA36BE88B15CE94925BBAA177358D81EC092C` | 1858141 | `CheckCredentialJSON` → valid: false, reason `revoked`; demo `CanEnterJSON` → allowed: false, `revoked` |
| Demo action after revoke | holder | SignGuestbook | not broadcast: the wallet's simulation failed | — | error text: `proofpass_demo: access denied, no valid credential (revoked)`; no SignGuestbook tx from the holder after block 1858141, `PolicyJSON` → still 1 entry |

## Links

- Registry: https://onyx.testnets.gno.land/r/g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733/proofpass
- The holder's passport (record #1 shown as revoked): https://onyx.testnets.gno.land/r/g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733/proofpass:u/g1nfgmhfnq9whf7c30vkuswjhqtqnsvmgzgcm4es
- The guestbook (one entry, signed before the revoke): https://onyx.testnets.gno.land/r/g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733/proofpass_demo

## Mainnet (`gnoland-1`)

Same key and the same contract files as on Onyx (`git diff` of `contracts/` and `demo-verifier/` against the Onyx deploy is empty). Deployed and run on Dec 17, 2026 with the Adena extension; every row below was checked on chain (`vm/qpkgmeta_json`, `vm/qeval`, `block_results`). On mainnet the credential stays **valid**: the revoke path is the one recorded on Onyx above.

| Item | Value |
|---|---|
| Date (UTC) | deploy 2026-12-17 04:39:40 (block 2340592); journey 14:52–14:59 (blocks 2349979–2350081) |
| ProofPass realm path | `gno.land/r/g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733/proofpass` |
| Demo realm path | `gno.land/r/g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733/proofpass_demo` |
| Package status (live / inert) | both live. Each passed the automatic review at gpas.gno.land and was enabled by the package approver an hour later: proofpass in block 2341513 (05:39 UTC, tx `0E6B28B66AB78557BD2E11968D6C1947A041416E3C8442E468AE226AFBE4CA85`), proofpass_demo in block 2342444 (06:40 UTC, tx `510B51443F4DECD3C4DDDCEBEAE523F697F34D1DB5865A01043305217D985286`) |
| Storage deposit charged at enable | proofpass 8.4601 GNOT (admin 66.372801 → 57.912701), proofpass_demo 1.2985 GNOT (57.903167 → 56.604667); the same as on Onyx |
| gnoweb | https://gno.land/r/g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733/proofpass |

| Step | Signer | Function | Tx hash | Height | Read result after |
|---|---|---|---|---|---|
| Deploy proofpass | admin | addpkg | `B6DC6A1E782CCAC5AB9ADF9D92C4BE7F3100B0E76109DDA43EF0F1FC315862BD` | 2340592 | gas used 50,760,466; live at 05:39 UTC |
| Fund the holder | admin | bank send (20 GNOT) | `CECDAE36519A017FF51B76906173504279F9F9275E8A5EA2ED3F3D60BB868B4E` | 2340759 | holder balance 20 GNOT |
| Deploy demo | admin | addpkg | `906BCE1F472F92A1A95F2BEC51D3C60DF75D62CF2720AE32E96464176DBFEB3D` | 2341520 | gas used 8,666,792; live at 06:40 UTC |
| Set demo policy | admin | SetPolicy | `1D44B110A7C772B76A365337E86E31149A2552149175F8E8BD5DA3437DE2C99E` | 2349979 | `PolicyJSON` → issuer = admin, kind `hackathon.builder`, 0 entries |
| Register issuer | admin | RegisterIssuer | `E644F12B7D8DF1AD15ADAC4A7E8BBC9DC6777B00AE984921D8D632FACC380DE2` | 2350002 | `GetIssuerJSON` → "ProofPass Demo Issuer", active, issued 0 |
| Create profile | holder | CreateProfile | `B0E58C8DFB64BAFDD1E880B837D42E0006A6B538E1135B7A1A826BE29FA3EBAA` | 2350018 | `GetProfileJSON` → "Demo Holder" |
| Offer | issuer | OfferAttestation | `98666F7D36B07222CD5D82CA3315EC272D5B422D60A377F35FCF71EF94890D2E` | 2350037 | `GetAttestationJSON(1)` → Pending, valid: false, reason `pending` |
| Accept | holder | AcceptAttestation | `D92F46A8F62967C04DDC65AE759C083EF3A08855B6176727D3327829CC518AFA` | 2350059 | `GetAttestationJSON(1)` → Active, valid |
| Demo action | holder | SignGuestbook | `C02DF6423B2D70F65597C49189AF1E6E0DCA0146B6BEB1F2DF833184A660005C` | 2350081 | `PolicyJSON` → 1 entry; the guestbook lists "gm from Gno.land mainnet", record #1 |

After the journey the registry page on gnoweb reads Profiles 1, Issuers 1, Records 1, Accepted 1, Revoked 0.

- Registry: https://gno.land/r/g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733/proofpass
- The holder's passport: https://gno.land/r/g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733/proofpass:u/g1nfgmhfnq9whf7c30vkuswjhqtqnsvmgzgcm4es
- The guestbook: https://gno.land/r/g1s0dcam0gtd9mm9dkwnrrdrn7lz72wj6g7ga733/proofpass_demo
- The same record in the live app: https://proofpass-ten.vercel.app/#/a/1
