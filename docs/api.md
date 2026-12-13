# ProofPass realm API

Realm: `gno.land/r/<ns>/proofpass`. Write functions are crossing functions (`cur realm` first). The caller is always `cur.Previous().Address()`, never an argument. Every rejection `panic`s, so the transaction reverts and state doesn't change. All error strings start with `proofpass:`.

## Writes

| Function | Who may call | Effect | Main rejections |
|---|---|---|---|
| `CreateProfile(displayName, bio string)` | anyone, once | creates the caller's profile | `profile already exists`, invalid text |
| `UpdateProfile(displayName, bio string)` | profile owner | updates own fields | `profile not found` |
| `RegisterIssuer(addr address, name, website string)` | admin | admits an issuer (active) | `not the registry admin`, `already registered`, bad website |
| `SetIssuerActive(addr address, active bool)` | admin | suspends or restores an issuer | `issuer not found`, `already has this status` |
| `TransferAdmin(newAdmin address)` | admin | hands over the admin role | `not the registry admin` |
| `ClaimAdmin()` | anyone, only while no admin exists | sets the admin | `admin is already set` (always, once deployed) |
| `OfferAttestation(subject address, kind, title, description, evidenceHash string, expiresAt int64) uint64` | active issuer | creates a `Pending` record and returns its ID | unknown/suspended issuer, no profile, self-issue, duplicate live record, expiry not in the future |
| `AcceptAttestation(id uint64)` | the subject | `Pending` → `Active` | not subject, not pending, expired offer, issuer suspended |
| `DeclineAttestation(id uint64)` | the subject | `Pending` → `Declined` (terminal) | not subject, not pending |
| `CancelOffer(id uint64)` | the issuing address | `Pending` → `Cancelled` (terminal) | not issuer, not pending |
| `RevokeAttestation(id uint64)` | the issuing address (even if suspended) | `Active` → `Revoked` (terminal) | not issuer, not active |

The admin is set to the deployer (`OriginCaller` of `addpkg`) in `init`. `ClaimAdmin` exists only so the registry can't end up without an admin when the package is loaded as an import in a test environment. On a deployed chain an admin always exists, so `ClaimAdmin` always fails.

### Input rules (enforced in the realm)

| Field | Rule |
|---|---|
| `displayName` | 1–48 characters, single line, no control/bidi characters, trimmed |
| `bio` | 0–160 characters, same rules |
| issuer `name` | 1–64 characters |
| `website` | empty, or `https://…` up to 200 characters, charset `A-Za-z0-9-._~:/?#@!$&+,;=%` |
| `kind` | 3–64 ASCII chars, `a-z0-9` segments joined by single `.`, `-` or `_` |
| `title` | 1–64 characters |
| `description` | 1–300 characters |
| `evidenceHash` | empty or 64 hex chars (optional `0x`), stored lowercase |
| `expiresAt` | `0` (never), or unix seconds strictly in the future |

One live record per subject + issuer + kind. Live means `Pending`, or `Active` and not expired. Re-issuing after revocation, decline, cancellation or expiry creates a new record with a new ID.

## Reads (typed, for other realms)

| Function | Returns |
|---|---|
| `Admin() address` | registry admin |
| `GetProfile(addr) (Profile, bool)` | copy |
| `GetIssuer(addr) (Issuer, bool)` | copy |
| `GetAttestation(id) (Attestation, Validity, bool)` | copy + validity computed now |
| `ListAttestations(subject, cursor uint64, limit int) ([]Attestation, next uint64)` | newest first |
| `ListIssued(issuer, cursor, limit) ([]Attestation, next uint64)` | newest first |
| `ListIssuers(cursor string, limit int) ([]Issuer, next string)` | by address |
| `HasValidCredential(subject, issuer address, kind string) bool` | the verification primitive |
| `CheckCredential(subject, issuer, kind) (valid bool, reason string, id uint64)` | with reason |
| `Stats() (profiles, issuers, attestations, accepted, revoked int)` | counters |

Pagination: `cursor` is an exclusive upper bound on ID (`0` starts at the newest). `limit` ≤ 0 means 20, and values above 50 are capped at 50. `next == 0` means there are no more pages.

Reasons: `valid`, `no_record`, `pending`, `declined`, `cancelled`, `revoked`, `expired`, `issuer_suspended`, `issuer_unknown`.

## Reads (JSON, for clients via `vm/qeval_json`)

`StatsJSON()`, `GetProfileJSON(addr)`, `GetIssuerJSON(addr)`, `GetAttestationJSON(id)`, `ListAttestationsJSON(addr, cursor, limit)`, `ListIssuedJSON(addr, cursor, limit)`, `ListIssuersJSON(cursor, limit)`, `CheckCredentialJSON(subject, issuer, kind)`. Missing objects return `null`. Strings are JSON-escaped, with `<`, `>`, `&` and control characters as `\u00XX`.

```bash
gnokey query vm/qeval_json -remote https://rpc.onyx.testnets.gno.land:443 \
  -data 'gno.land/r/<ns>/proofpass.CheckCredentialJSON("g1holder…","g1issuer…","hackathon.builder")'
```

The web app reads `results[0].V.value` from the `vm/qeval_json` response and parses it as JSON.

## Events

`ProfileCreated`, `ProfileUpdated`, `IssuerRegistered`, `IssuerStatusChanged`, `AdminTransferred`, `AttestationOffered`, `AttestationAccepted`, `AttestationDeclined`, `AttestationCancelled`, `AttestationRevoked`. Attestation events carry `id`, `subject`, `issuer` and `kind`.

## Demo verifier (`gno.land/r/<ns>/proofpass_demo`)

| Function | Notes |
|---|---|
| `SetPolicy(issuer address, kind string)` | demo owner (deployer) only: which issuer and kind to trust |
| `SignGuestbook(message string) int` | restricted action: requires `CheckCredential(caller, issuer, kind)` to be valid at call time |
| `CanEnter(addr) (bool, reason, recordID)`, `CanEnterJSON(addr)`, `Policy()`, `PolicyJSON()` | reads |
