import type { Attestation } from "./api";

export const shortAddr = (a: string) => (a.length > 16 ? `${a.slice(0, 8)}…${a.slice(-5)}` : a);

const dateFmt = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "short", day: "numeric" });
const timeFmt = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export const fmtDate = (ts: number) => (ts ? dateFmt.format(new Date(ts * 1000)) : "");
export const fmtTime = (ts: number) => (ts ? timeFmt.format(new Date(ts * 1000)) : "");

/** Display state combining stored status with read-time validity. */
export type Tone = "valid" | "pending" | "warn" | "ended" | "revoked";

export function displayState(a: Attestation): { label: string; tone: Tone } {
  switch (a.reason) {
    case "valid":
      return { label: "Valid", tone: "valid" };
    case "pending":
      return { label: "Awaiting holder", tone: "pending" };
    case "expired":
      return { label: a.status === "Pending" ? "Offer expired" : "Expired", tone: "warn" };
    case "issuer_suspended":
      return { label: "Issuer suspended", tone: "warn" };
    case "revoked":
      return { label: "Revoked", tone: "revoked" };
    case "declined":
      return { label: "Declined", tone: "ended" };
    case "cancelled":
      return { label: "Withdrawn", tone: "ended" };
    default:
      return { label: a.status, tone: "ended" };
  }
}

/** Small deterministic hash (FNV-1a) used to derive visuals from on-chain data. */
export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function mulberry(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Machine-readable-zone style lines, in the spirit of ICAO 9303 (not a real MRZ). */
export function mrzLines(name: string, address: string, since: number, net = "ONYX"): [string, string] {
  const clean = (s: string) =>
    s
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "<")
      .replace(/^<+|<+$/g, "");
  const pad = (s: string, n: number) => (s + "<".repeat(n)).slice(0, n);
  const l1 = pad(`P<GNO${clean(name) || "HOLDER"}<<PROOFPASS`, 44);
  const d = since ? new Date(since * 1000) : null;
  const ymd = d
    ? `${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`
    : "000000";
  const l2 = pad(`${address.toUpperCase().slice(0, 30)}<${ymd}<${net}`, 44);
  return [l1, l2];
}

export function relTime(ts: number, now = Date.now() / 1000): string {
  const d = ts - now;
  const abs = Math.abs(d);
  const rtf = new Intl.RelativeTimeFormat("en-US", { numeric: "auto" });
  if (abs < 3600) return rtf.format(Math.round(d / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(d / 3600), "hour");
  if (abs < 86400 * 45) return rtf.format(Math.round(d / 86400), "day");
  return rtf.format(Math.round(d / (86400 * 30)), "month");
}
