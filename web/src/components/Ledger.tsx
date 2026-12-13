import type { Attestation } from "../lib/api";
import { fmtDate, type Tone } from "../lib/format";

interface Event {
  at: number;
  what: string;
  by?: string;
  a: Attestation;
  tone: Tone;
}

/** Every state change of a set of records, newest first, grouped by month like a register. */
export function Ledger({ records, now, perspective }: { records: Attestation[]; now: number; perspective: "holder" | "issuer" }) {
  const events: Event[] = [];
  for (const a of records) {
    events.push({ at: a.offeredAt, what: "Offered", by: perspective === "holder" ? a.issuerName || "an unregistered issuer" : undefined, a, tone: "pending" });
    if (a.acceptedAt) events.push({ at: a.acceptedAt, what: "Stamped", a, tone: "valid" });
    if (a.status === "Declined") events.push({ at: a.closedAt, what: "Declined", a, tone: "ended" });
    if (a.status === "Cancelled") events.push({ at: a.closedAt, what: "Offer withdrawn", a, tone: "ended" });
    if (a.revokedAt) events.push({ at: a.revokedAt, what: "Revoked by issuer", a, tone: "revoked" });
    if (a.expiresAt && a.expiresAt <= now && (a.status === "Active" || a.status === "Pending"))
      events.push({ at: a.expiresAt, what: "Expired", a, tone: "warn" });
  }
  const rank = (e: Event) => (e.what === "Stamped" ? 1 : 0);
  events.sort((x, y) => y.at - x.at || y.a.id - x.a.id || rank(y) - rank(x));
  if (!events.length) return null;
  const monthFmt = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" });
  let lastMonth = "";
  return (
    <ol className="ledger" data-reveal="stagger">
      {events.slice(0, 60).flatMap((e, i) => {
        const m = monthFmt.format(new Date(e.at * 1000));
        const head = m !== lastMonth ? [<li key={`m${i}`} className="ledger-month" aria-hidden="true">{m}</li>] : [];
        lastMonth = m;
        return [
          ...head,
          <li key={i} className="ledger-row">
            <time dateTime={new Date(e.at * 1000).toISOString()}>{fmtDate(e.at)}</time>
            <span className={`status tone-${e.tone}`}>{e.what}</span>
            <span className="ledger-what">
              <a href={`#/a/${e.a.id}`}>{e.a.title}</a>
              {e.by && <span className="dim"> from {e.by}</span>}
            </span>
            <span className="ledger-no mono">No. {e.a.id}</span>
          </li>,
        ];
      })}
    </ol>
  );
}
