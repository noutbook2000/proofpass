# Architecture and trust model

```mermaid
flowchart TD
    H[Holder] --> W[Adena / gnokey]
    I[Issuer] --> W
    A[Admin] --> W
    W -->|signed MsgCall| R[r/ns/proofpass]
    R --> P[(profiles)]
    R --> S[(issuers)]
    R --> B[(attestations + indexes)]
    R --> V[Render: gnoweb view]
    D[r/ns/proofpass_demo] -->|CheckCredential, on-chain| R
    F[Web app] -->|abci_query vm/qeval_json, vm/qrender| Q[RPC]
    Q --> R
```

There is no backend or database. The web app only reads through RPC and asks the wallet to sign. It never decides permissions: every rule is enforced again in the realm.

## State

All state lives in `avl.Tree`s inside the realm:

| Tree | Key | Value |
|---|---|---|
| `profiles` | owner address | `*Profile` |
| `issuers` | issuer address | `*Issuer` |
| `attestations` | 20-digit zero-padded ID | `*Attestation` |
| `bySubject` | `subject/ID` | — (index for holder listings) |
| `byIssuer` | `issuer/ID` | — (index for issuer listings) |
| `byCombo` | `subject\|issuer\|kind` | latest ID (duplicate prevention and verification) |

Records are never deleted. Verification looks up the latest record for the combination, so a re-issued credential supersedes a revoked or expired one. Re-issuance is blocked while a pending or active record is live, so the latest record is always the one that matters.

## Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Pending: issuer offers
    Pending --> Active: holder accepts
    Pending --> Declined: holder declines
    Pending --> Cancelled: issuer withdraws
    Active --> Revoked: issuer revokes
    Declined --> [*]
    Cancelled --> [*]
    Revoked --> [*]
```

Expiry and issuer suspension are not stored states. They are computed on every read (`validityOf`), so no background transaction is needed and restoring an issuer immediately restores its unrevoked, unexpired credentials.

## Security notes

- **Caller identity:** `cur.Previous().Address()` in every write. No function takes an "acting as" address. A realm calling ProofPass acts as itself, so a DAO realm can be an issuer or a holder, but no realm can act as a user.
- **Admin limits:** the admin can only admit, suspend or restore issuers and hand over the role. It can't offer, accept, revoke, edit or delete anyone's records.
- **No exposed internals:** read functions return value copies. Trees and pointers never leave the realm.
- **Render safety:** user text is stripped of bidi and zero-width characters and backslash-escaped for Markdown (which also neutralizes raw HTML). `|` is escaped, and line breaks are rejected at write time. Websites are only stored if they pass a strict https and character check, so they can't break out of a link destination.
- **Bounded work:** list pages are capped at 50. Render pages show 20 records.
- **Gno quirk found while testing (v1.8.0-rc.1):** raw string literals with `\uXXXX` sequences are unescaped by the VM. The realm avoids backslashes in raw strings for this reason.

## Trust model and limitations

ProofPass proves that a specific address issued an attestation under this realm's rules, that the holder accepted it with their own signature, and what its status is now.

It does **not** prove:

- that the described event happened, or that an evidence file is genuine (a hash only pins a file; it doesn't vouch for its contents);
- a person's real-world identity (no KYC);
- academic or legal qualifications.

Issuer admission is a **centralized policy** in this MVP: one registry admin decides who may issue. Verifiers still choose which issuers they trust: `HasValidCredential` takes the trusted issuer as a parameter, and the demo realm trusts exactly one. Credentials can't be transferred, sold or reassigned; nothing in the API moves a record to another subject. Private credentials, zero-knowledge proofs, permissionless issuer models and delegation/recovery are out of scope and not implemented.
