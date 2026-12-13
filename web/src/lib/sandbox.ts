// Sandbox: an in-browser simulation of the ProofPass and demo realms, used only
// in builds with VITE_PP_SANDBOX=1. It mirrors the realm rules so the app can be
// tried without a chain. NOTHING here is on-chain; the UI says so on every page.

import { setWalletStandIn } from "./wallet";
export const SANDBOX = (import.meta.env as Record<string, string | undefined>).VITE_PP_SANDBOX === "1";

export const ROLES = {
  admin: { label: "Registry admin", address: "g1ve5vcz9qzyzg4psxx5cufm0v6ezlvkxkaxkp4j" },
  issuer: { label: "Issuer", address: "g1mzsee8jkzazde9d34grhesyagucys4l2exn9fa" },
  holder: { label: "Holder", address: "g1gvm5a2dw8c974c5f4x5uuppxxzc0e42ak368z5" },
} as const;
export type Role = keyof typeof ROLES;

type Status = "Pending" | "Active" | "Declined" | "Cancelled" | "Revoked";
interface Profile { owner: string; displayName: string; bio: string; createdAt: number; updatedAt: number }
interface Issuer { address: string; name: string; website: string; active: boolean; registeredAt: number; updatedAt: number; issued: number }
interface Att {
  id: number; subject: string; issuer: string; kind: string; title: string; description: string; evidenceHash: string;
  offeredAt: number; acceptedAt: number; expiresAt: number; revokedAt: number; closedAt: number; status: Status;
}
interface Entry { holder: string; message: string; at: number; record: number }
interface State {
  admin: string; profiles: Record<string, Profile>; issuers: Record<string, Issuer>; atts: Att[];
  accepted: number; revoked: number; height: number; txs: Record<string, { height: number }>;
  demo: { owner: string; issuer: string; kind: string; entries: Entry[] };
  role: Role;
}

// v2: a fresh sandbox now opens on a register that already has a few people in it
const KEY = "proofpass.sandbox.v2";
const now = () => Math.floor(Date.now() / 1000);

/**
 * Demo people. They make the register look like one in use: other holders, two more issuers,
 * marks that were stamped, one still waiting and one revoked. The holder you act as ("Ada",
 * ROLES.holder) starts with no passport, so the whole journey is still yours to walk.
 */
const DEMO = {
  kyiv: "g1q3dzpjrvvmrvfjfzu7eq6mmzw0kyfsqf2t5uh2",
  dao: "g1r8u6l2qz6xk0jx5w4x9e6d2h4cmq7v9p0s3nfa",
  olena: "g1z0q6fd7frdp2r5rds0xte0lkcz3e62jeseg905",
  marko: "g1hd3gwzevxwf0a3d2xlgz6tymzk5ujmd3uxsxkd",
  ines: "g14whgykzc0gqdpdh837q94ymh2kgfukhukhcd4u",
  kenji: "g18spmlx57usqvjuwvq5znu0n5amgcw2fzqf5up0",
};

function fresh(): State {
  const t = now();
  const d = 86400;
  const gnome = ROLES.issuer.address;
  const issuer = (address: string, name: string, website: string, daysAgo: number, issued: number): Issuer => ({
    address, name, website, active: true, registeredAt: t - daysAgo * d, updatedAt: t - daysAgo * d, issued,
  });
  const profile = (owner: string, displayName: string, bio: string, daysAgo: number): Profile => ({
    owner, displayName, bio, createdAt: t - daysAgo * d, updatedAt: t - daysAgo * d,
  });
  let id = 0;
  const att = (
    subject: string, by: string, kind: string, title: string, description: string,
    offered: number, o: { accepted?: number; revoked?: number; hash?: string } = {},
  ): Att => ({
    id: ++id, subject, issuer: by, kind, title, description, evidenceHash: o.hash ?? "",
    offeredAt: t - offered * d, acceptedAt: o.accepted ? t - o.accepted * d : 0, expiresAt: 0,
    revokedAt: o.revoked ? t - o.revoked * d : 0, closedAt: 0,
    status: o.revoked ? "Revoked" : o.accepted ? "Active" : "Pending",
  });
  const atts = [
    att(DEMO.olena, DEMO.kyiv, "course.completed", "Gno Fundamentals", "Six weeks of realm exercises, all of them handed in.", 44, { accepted: 43 }),
    att(DEMO.marko, DEMO.kyiv, "course.completed", "Gno Fundamentals", "Six weeks of realm exercises, all of them handed in.", 44, { accepted: 41 }),
    att(DEMO.olena, DEMO.dao, "dao.contributor", "Core Contributor", "Reviewed and merged realm changes for the DAO.", 30, { accepted: 29, revoked: 6 }),
    att(DEMO.ines, DEMO.dao, "grant.recipient", "Grant Recipient", "Funded to write an avl-tree pagination guide.", 21, { accepted: 21 }),
    att(DEMO.kenji, DEMO.kyiv, "workshop.speaker", "Workshop Speaker", "Ran the evening on crossing functions.", 15, { accepted: 14 }),
    att(DEMO.olena, gnome, "hackathon.builder", "Hackathon Builder", "Shipped a realm during the Gnome Tavern hackathon.", 9, {
      accepted: 8, hash: "ef048ac4bc4a0de9afbd28e559fedb8b579919696c5a2dc6c9c01a7df8026d2e",
    }),
    att(DEMO.ines, gnome, "hackathon.builder", "Hackathon Builder", "Shipped a realm during the Gnome Tavern hackathon.", 7, { accepted: 7 }),
    att(DEMO.marko, gnome, "hackathon.mentor", "Mentor", "Helped three teams through their first deployment.", 2),
  ];
  return {
    admin: ROLES.admin.address,
    profiles: {
      [DEMO.olena]: profile(DEMO.olena, "Olena Kravets", "Gno realm developer. Builds small tools for DAOs.", 46),
      [DEMO.marko]: profile(DEMO.marko, "Marko", "", 45),
      [DEMO.ines]: profile(DEMO.ines, "Ines Duarte", "Writes docs nobody has to ask twice about.", 25),
      [DEMO.kenji]: profile(DEMO.kenji, "Kenji Mori", "", 16),
    },
    issuers: {
      [gnome]: issuer(gnome, "Gnome Tavern Hackathon", "https://dorahacks.io/hackathon/gnome-tavern", 12, 3),
      [DEMO.kyiv]: issuer(DEMO.kyiv, "Kyiv Gno Study Group", "", 60, 3),
      [DEMO.dao]: issuer(DEMO.dao, "Realm Builders DAO", "", 35, 2),
    },
    atts,
    accepted: atts.filter((a) => a.acceptedAt > 0).length,
    revoked: atts.filter((a) => a.status === "Revoked").length,
    height: 412,
    txs: {},
    demo: {
      owner: ROLES.admin.address, issuer: gnome, kind: "hackathon.builder",
      entries: [
        { holder: DEMO.olena, message: "Shipped it. See you at the next one.", at: t - 8 * d, record: 6 },
        { holder: DEMO.ines, message: "gm from Lisbon", at: t - 6 * d, record: 7 },
      ],
    },
    role: "holder",
  };
}

let S: State = load();
function load(): State {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) return { ...fresh(), ...JSON.parse(raw) };
  } catch { /* storage unavailable */ }
  return fresh();
}
function save() {
  try { window.localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* in-memory only */ }
  changed.forEach((f) => f());
}

/** Called after every change to the sandbox (a transaction, a role switch, a reset). */
const changed = new Set<() => void>();
export function onSandboxChange(fn: () => void): () => void {
  changed.add(fn);
  return () => { changed.delete(fn); };
}

export function resetSandbox() {
  const role = S.role;
  S = fresh();
  S.role = role;
  save();
}

const listeners = new Set<() => void>();
export function currentRole(): Role { return S.role; }

/** What the tour needs to know: does the holder have a passport, and where is their record. */
export function tourFacts(holder: string, issuer: string, kind: string) {
  const a = latest(holder, issuer, kind);
  return { passport: !!S.profiles[holder], id: a?.id ?? 0, status: (a?.status ?? null) as Status | null };
}
export function setRole(r: Role) {
  S.role = r;
  save();
  listeners.forEach((f) => f());
}

// ---------- validation (mirrors validate.gno) ----------
const fail = (m: string): never => { throw new Error("proofpass: " + m); };
const runes = (s: string) => [...s].length;
const CTRL = new RegExp("[" + String.fromCharCode(0) + "-" + String.fromCharCode(0x1f) + String.fromCharCode(0x7f) + "-" + String.fromCharCode(0x9f) + String.fromCharCode(0x2028, 0x2029) + "]");
function text(field: string, s: string, min: number, max: number) {
  s = s.trim();
  const n = runes(s);
  if (n < min) fail(min === 1 ? `${field} is required` : `${field} is too short`);
  if (n > max) fail(`${field} is too long`);
  if (CTRL.test(s)) fail(`${field} contains control characters`);
  return s;
}
const ADDR = /^g1[02-9ac-hj-np-z]{38}$/;
function kindOk(k: string) {
  if (k.length < 3 || k.length > 64) fail("kind must be 3-64 characters");
  if (!/^[a-z0-9]+([._-][a-z0-9]+)*$/.test(k)) fail("kind must use only a-z, 0-9, '.', '-', '_'");
  return k;
}
function hashOk(h: string) {
  h = h.trim();
  if (!h) return "";
  h = h.toLowerCase().replace(/^0x/, "");
  if (!/^[0-9a-f]{64}$/.test(h)) fail("evidenceHash must be a 64-character hex SHA-256 digest");
  return h;
}
function siteOk(u: string) {
  u = u.trim();
  if (!u) return "";
  if (!/^https:\/\/[A-Za-z0-9][A-Za-z0-9\-._~:/?#@!$&+,;=%]*$/.test(u) || u.length > 200) fail("website must start with https://");
  return u;
}

// ---------- reads ----------
function validity(a: Att, t = now()) {
  if (a.status === "Pending") return "pending";
  if (a.status === "Declined") return "declined";
  if (a.status === "Cancelled") return "cancelled";
  if (a.status === "Revoked") return "revoked";
  if (a.expiresAt && a.expiresAt <= t) return "expired";
  const i = S.issuers[a.issuer];
  if (!i) return "issuer_unknown";
  if (!i.active) return "issuer_suspended";
  return "valid";
}
function view(a: Att) {
  const i = S.issuers[a.issuer];
  const reason = validity(a);
  return { ...a, issuerName: i?.name ?? "", issuerActive: !!i?.active, valid: reason === "valid", reason };
}
function latest(subject: string, issuer: string, kind: string) {
  for (let k = S.atts.length - 1; k >= 0; k--) {
    const a = S.atts[k];
    if (a.subject === subject && a.issuer === issuer && a.kind === kind) return a;
  }
  return null;
}
function page(filter: (a: Att) => boolean, cursor: number, limit: number) {
  limit = limit <= 0 ? 20 : Math.min(limit, 50);
  const xs = S.atts.filter((a) => filter(a) && (cursor === 0 || a.id < cursor)).sort((x, y) => y.id - x.id);
  const items = xs.slice(0, limit);
  return { items: items.map(view), next: xs.length > limit ? items[items.length - 1].id : 0 };
}
function check(subject: string, issuer: string, kind: string) {
  const a = latest(subject, issuer, kind);
  if (!a) return { valid: false, reason: "no_record", id: 0, attestation: null };
  const v = view(a);
  return { valid: v.valid, reason: v.reason, id: a.id, attestation: v };
}

const READS: Record<string, (...a: never[]) => unknown> = {
  StatsJSON: () => ({
    admin: S.admin, profiles: Object.keys(S.profiles).length, issuers: Object.keys(S.issuers).length,
    attestations: S.atts.length, accepted: S.accepted, revoked: S.revoked, now: now(), maxPageSize: 50,
  }),
  GetProfileJSON: (a: string) => S.profiles[a] ?? null,
  GetIssuerJSON: (a: string) => S.issuers[a] ?? null,
  GetAttestationJSON: (id: number) => { const a = S.atts.find((x) => x.id === id); return a ? view(a) : null; },
  ListAttestationsJSON: (a: string, c: number, l: number) => page((x) => x.subject === a, c, l),
  ListIssuedJSON: (a: string, c: number, l: number) => page((x) => x.issuer === a, c, l),
  ListIssuersJSON: (c: string, l: number) => {
    l = l <= 0 ? 20 : Math.min(l, 50);
    const xs = Object.values(S.issuers).sort((x, y) => (x.address < y.address ? -1 : 1)).filter((x) => !c || x.address > c);
    const items = xs.slice(0, l);
    return { items, next: xs.length > l ? items[items.length - 1].address : "" };
  },
  CheckCredentialJSON: (s: string, i: string, k: string) => check(s, i, k),
  PolicyJSON: () => ({ owner: S.demo.owner, issuer: S.demo.issuer, kind: S.demo.kind, entries: S.demo.entries.length }),
  CanEnterJSON: (a: string) => {
    if (!S.demo.issuer) return { allowed: false, reason: "no_policy", record: 0 };
    const c = check(a, S.demo.issuer, S.demo.kind);
    return { allowed: c.valid, reason: c.reason, record: c.id };
  },
};

// ---------- writes (mirror proofpass.gno / demo.gno) ----------
function mustAtt(id: number) { const a = S.atts.find((x) => x.id === Number(id)); if (!a) fail("attestation not found"); return a!; }
function live(a: Att | null) { return !!a && (a.status === "Pending" || a.status === "Active") && !(a.expiresAt && a.expiresAt <= now()); }

const WRITES: Record<string, (caller: string, args: string[]) => unknown> = {
  CreateProfile(caller, [name, bio]) {
    if (S.profiles[caller]) fail("profile already exists for caller");
    const t = now();
    S.profiles[caller] = { owner: caller, displayName: text("displayName", name, 1, 48), bio: text("bio", bio, 0, 160), createdAt: t, updatedAt: t };
  },
  UpdateProfile(caller, [name, bio]) {
    const p = S.profiles[caller] ?? fail("profile not found");
    p.displayName = text("displayName", name, 1, 48);
    p.bio = text("bio", bio, 0, 160);
    p.updatedAt = now();
  },
  RegisterIssuer(caller, [addr, name, site]) {
    if (caller !== S.admin) fail("caller is not the registry admin");
    if (!ADDR.test(addr)) fail("issuer is not a valid address");
    if (S.issuers[addr]) fail("issuer already registered");
    const t = now();
    S.issuers[addr] = { address: addr, name: text("name", name, 1, 64), website: siteOk(site), active: true, registeredAt: t, updatedAt: t, issued: 0 };
  },
  SetIssuerActive(caller, [addr, active]) {
    if (caller !== S.admin) fail("caller is not the registry admin");
    const i = S.issuers[addr] ?? fail("issuer not found");
    const on = active === "true";
    if (i.active === on) fail("issuer already has this status");
    i.active = on;
    i.updatedAt = now();
  },
  OfferAttestation(caller, [subject, kind, title, desc, hash, exp]) {
    const iss = S.issuers[caller] ?? fail("issuer not found");
    if (!iss.active) fail("issuer is not active");
    if (!ADDR.test(subject)) fail("subject is not a valid address");
    if (!S.profiles[subject]) fail("profile not found");
    if (subject === caller) fail("issuer cannot attest to itself");
    kind = kindOk(kind);
    const t = now();
    const expiresAt = Number(exp) || 0;
    if (expiresAt < 0 || (expiresAt !== 0 && expiresAt <= t)) fail("expiresAt must be in the future or 0");
    const a: Att = {
      id: S.atts.length + 1, subject, issuer: caller, kind, title: text("title", title, 1, 64), description: text("description", desc, 1, 300),
      evidenceHash: hashOk(hash), offeredAt: t, acceptedAt: 0, expiresAt, revokedAt: 0, closedAt: 0, status: "Pending",
    };
    if (live(latest(subject, caller, kind))) fail("a live offer or active credential already exists for this subject, issuer and kind");
    S.atts.push(a);
    iss.issued++;
    return a.id;
  },
  AcceptAttestation(caller, [id]) {
    const a = mustAtt(Number(id));
    if (a.subject !== caller) fail("only the subject can respond to this offer");
    if (a.status !== "Pending") fail("attestation is not pending");
    if (a.expiresAt && a.expiresAt <= now()) fail("offer has expired");
    if (!S.issuers[a.issuer]?.active) fail("issuer is not active");
    a.status = "Active";
    a.acceptedAt = now();
    S.accepted++;
  },
  DeclineAttestation(caller, [id]) {
    const a = mustAtt(Number(id));
    if (a.subject !== caller) fail("only the subject can respond to this offer");
    if (a.status !== "Pending") fail("attestation is not pending");
    a.status = "Declined";
    a.closedAt = now();
  },
  CancelOffer(caller, [id]) {
    const a = mustAtt(Number(id));
    if (a.issuer !== caller) fail("only the issuing address can do this");
    if (a.status !== "Pending") fail("attestation is not pending");
    a.status = "Cancelled";
    a.closedAt = now();
  },
  RevokeAttestation(caller, [id]) {
    const a = mustAtt(Number(id));
    if (a.issuer !== caller) fail("only the issuing address can do this");
    if (a.status !== "Active") fail("attestation is not active");
    a.status = "Revoked";
    a.revokedAt = now();
    S.revoked++;
  },
  SignGuestbook(caller, [msg]) {
    const c = check(caller, S.demo.issuer, S.demo.kind);
    if (!c.valid) throw new Error(`proofpass_demo: access denied, no valid credential (${c.reason})`);
    const m = msg.trim();
    if (!m || runes(m) > 140) throw new Error("proofpass_demo: message must be 1-140 characters without line breaks");
    S.demo.entries.push({ holder: caller, message: m, at: now(), record: c.id });
  },
};

// ---------- RPC + wallet stand-ins ----------
const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));

function evalExpr(data: string): string {
  const m = data.match(/^gno\.land\/r\/[^.]+\.(\w+)\(([\s\S]*)\)$/);
  if (!m || !READS[m[1]]) throw new Error("not declared");
  const args = JSON.parse(`[${m[2]}]`) as never[];
  return JSON.stringify(READS[m[1]](...args));
}

export async function sandboxRpc(method: string, params: Record<string, unknown>): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 120));
  if (method === "status") return { node_info: { network: "sandbox" } };
  if (method === "tx") {
    const t = S.txs[String(params.hash)];
    if (!t) throw Object.assign(new Error("tx not found"), { notfound: true });
    return { height: String(t.height), tx_result: { ResponseBase: { Error: null, Log: "" } } };
  }
  if (method === "abci_query") {
    const data = new TextDecoder().decode(Uint8Array.from(atob(String(params.data)), (c) => c.charCodeAt(0)));
    try {
      const v = evalExpr(data);
      return { response: { ResponseBase: { Error: null, Data: b64(JSON.stringify({ results: [{ T: { "@type": "/gno.PrimitiveType", value: "16" }, V: { "@type": "/gno.StringValue", value: v } }] })) } } };
    } catch (e) {
      return { response: { ResponseBase: { Error: { value: (e as Error).message }, Data: null } } };
    }
  }
  throw new Error("unsupported in sandbox");
}

function installWallet() {
  const ok = <T,>(data: T, type = "SUCCESS") => ({ status: "success" as const, code: 0, type, message: "", data });
  // registered with lib/wallet, never put on window.adena, where a real Adena extension would
  // replace it (and the visitor's real wallet would be asked to sign)
  setWalletStandIn({
    async AddEstablish() { return ok({}, "CONNECTION_SUCCESS"); },
    async GetAccount() { return ok({ address: ROLES[S.role].address, chainId: "sandbox", status: "ACTIVE" }); },
    async SwitchNetwork() { return ok({}, "REDUNDANT_CHANGE_REQUEST"); },
    async AddNetwork() { return ok({}); },
    async DoContract(p) {
      await new Promise((r) => setTimeout(r, 500));
      const m = p.messages[0].value as { caller: string; func: string; args: string[] };
      const before = JSON.stringify(S);
      try {
        WRITES[m.func](m.caller, m.args);
      } catch (e) {
        S = JSON.parse(before); // revert, like a failed transaction
        return { status: "failure" as const, code: 4005, type: "TRANSACTION_FAILED", message: (e as Error).message, data: {} };
      }
      S.height++;
      const hash = b64(String(Math.random()) + Date.now()).slice(0, 44);
      S.txs[hash] = { height: S.height };
      save();
      return ok({ hash, height: String(S.height) }, "TRANSACTION_SUCCESS");
    },
    On(_e: string, cb: (v: string) => void) { listeners.add(() => cb("")); return true; },
  });
}

if (SANDBOX) {
  installWallet();
  try { window.localStorage.setItem("proofpass.connected", "1"); } catch { /* ignore */ }
}
