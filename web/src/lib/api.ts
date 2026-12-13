// Typed access to the ProofPass realm. Every value here is read from chain.

import { DEMO_REALM, REALM, type Network } from "./config";
import { evalJSON, q } from "./rpc";
import type { CallSpec } from "./wallet";

export type Status = "Pending" | "Active" | "Declined" | "Cancelled" | "Revoked";
export type Reason =
  | "valid"
  | "no_record"
  | "pending"
  | "declined"
  | "cancelled"
  | "revoked"
  | "expired"
  | "issuer_suspended"
  | "issuer_unknown"
  | "no_policy";

export interface Profile {
  owner: string;
  displayName: string;
  bio: string;
  createdAt: number;
  updatedAt: number;
}

export interface Issuer {
  address: string;
  name: string;
  website: string;
  active: boolean;
  registeredAt: number;
  updatedAt: number;
  issued: number;
}

export interface Attestation {
  id: number;
  subject: string;
  issuer: string;
  issuerName: string;
  issuerActive: boolean;
  kind: string;
  title: string;
  description: string;
  evidenceHash: string;
  offeredAt: number;
  acceptedAt: number;
  expiresAt: number;
  revokedAt: number;
  closedAt: number;
  status: Status;
  valid: boolean;
  reason: Reason;
}

export interface Page<T, C> {
  items: T[];
  next: C;
}

export interface Stats {
  admin: string;
  profiles: number;
  issuers: number;
  attestations: number;
  accepted: number;
  revoked: number;
  now: number;
  maxPageSize: number;
}

export interface Check {
  valid: boolean;
  reason: Reason;
  id: number;
  attestation: Attestation | null;
}

export const ADDRESS_RE = /^g1[02-9ac-hj-np-z]{38}$/;
export const KIND_RE = /^[a-z0-9]+([._-][a-z0-9]+)*$/;
export const isAddress = (s: string) => ADDRESS_RE.test(s.trim());

const addr = (a: string) => {
  if (!isAddress(a)) throw new Error("Enter a valid g1… address.");
  return q(a.trim());
};

export const api = {
  stats: (n: Network) => evalJSON<Stats>(n, REALM, "StatsJSON()"),
  profile: (n: Network, a: string) => evalJSON<Profile | null>(n, REALM, `GetProfileJSON(${addr(a)})`),
  issuer: (n: Network, a: string) => evalJSON<Issuer | null>(n, REALM, `GetIssuerJSON(${addr(a)})`),
  attestation: (n: Network, id: number) => evalJSON<Attestation | null>(n, REALM, `GetAttestationJSON(${Math.trunc(id)})`),
  held: (n: Network, a: string, cursor = 0, limit = 50) =>
    evalJSON<Page<Attestation, number>>(n, REALM, `ListAttestationsJSON(${addr(a)},${cursor},${limit})`),
  issued: (n: Network, a: string, cursor = 0, limit = 50) =>
    evalJSON<Page<Attestation, number>>(n, REALM, `ListIssuedJSON(${addr(a)},${cursor},${limit})`),
  issuers: (n: Network, cursor = "", limit = 50) =>
    evalJSON<Page<Issuer, string>>(n, REALM, `ListIssuersJSON(${q(cursor)},${limit})`),
  check: (n: Network, subject: string, issuer: string, kind: string) =>
    evalJSON<Check>(n, REALM, `CheckCredentialJSON(${addr(subject)},${addr(issuer)},${q(kind)})`),
  demoPolicy: (n: Network) =>
    evalJSON<{ owner: string; issuer: string; kind: string; entries: number }>(n, DEMO_REALM, "PolicyJSON()"),
  demoCanEnter: (n: Network, a: string) =>
    evalJSON<{ allowed: boolean; reason: Reason; record: number }>(n, DEMO_REALM, `CanEnterJSON(${addr(a)})`),
};

/** Load every page of a cursor-paginated list (bounded by `max`). */
export async function all<T>(
  load: (cursor: number) => Promise<Page<T, number>>,
  max = 500,
): Promise<T[]> {
  const out: T[] = [];
  let cursor = 0;
  for (;;) {
    const p = await load(cursor);
    out.push(...p.items);
    if (!p.next || out.length >= max) return out;
    cursor = p.next;
  }
}

// Write calls: what each action sends. The realm re-validates everything.
export const calls = {
  createProfile: (name: string, bio: string): CallSpec => ({ pkgPath: REALM, func: "CreateProfile", args: [name, bio] }),
  updateProfile: (name: string, bio: string): CallSpec => ({ pkgPath: REALM, func: "UpdateProfile", args: [name, bio] }),
  registerIssuer: (a: string, name: string, website: string): CallSpec => ({
    pkgPath: REALM,
    func: "RegisterIssuer",
    args: [a, name, website],
  }),
  setIssuerActive: (a: string, active: boolean): CallSpec => ({
    pkgPath: REALM,
    func: "SetIssuerActive",
    args: [a, String(active)],
  }),
  offer: (subject: string, kind: string, title: string, description: string, hash: string, expiresAt: number): CallSpec => ({
    pkgPath: REALM,
    func: "OfferAttestation",
    args: [subject, kind, title, description, hash, String(expiresAt)],
  }),
  accept: (id: number): CallSpec => ({ pkgPath: REALM, func: "AcceptAttestation", args: [String(id)] }),
  decline: (id: number): CallSpec => ({ pkgPath: REALM, func: "DeclineAttestation", args: [String(id)] }),
  cancel: (id: number): CallSpec => ({ pkgPath: REALM, func: "CancelOffer", args: [String(id)] }),
  revoke: (id: number): CallSpec => ({ pkgPath: REALM, func: "RevokeAttestation", args: [String(id)] }),
  signGuestbook: (msg: string): CallSpec => ({ pkgPath: DEMO_REALM, func: "SignGuestbook", args: [msg] }),
};

export const REASON_TEXT: Record<Reason, string> = {
  valid: "Active, unexpired, and the issuer is currently admitted.",
  no_record: "No credential of this kind from this issuer exists for this address.",
  pending: "The offer hasn't been accepted by the holder yet.",
  declined: "The holder declined this offer.",
  cancelled: "The issuer withdrew this offer before it was accepted.",
  revoked: "The issuer revoked this credential.",
  expired: "This credential has passed its expiry date.",
  issuer_suspended: "The registry has suspended this issuer, so its credentials don't verify right now.",
  issuer_unknown: "The issuer isn't in the registry.",
  no_policy: "The demo realm hasn't been told which issuer to trust yet.",
};
