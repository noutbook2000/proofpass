import { useEffect, useState } from "react";
import { Ledger } from "../components/Ledger";
import { Seal, SealFor, identityInputs } from "../components/Seal";
import { Addr, Empty, EmptyMark, ErrorNote, Field, PageHead, Skeleton, NeedsWallet, StatusPill, hasControl, runeLen } from "../components/ui";
import { KIND_RE, all, api, calls, isAddress, type Attestation } from "../lib/api";
import { displayState, fmtDate, shortAddr } from "../lib/format";
import { useApp, useLoad } from "../state";
import { useDraft } from "../lib/tour";

export function IssuerDesk() {
  const { issuerSelf, address, stats, profile } = useApp();
  return (
    <section className="page">
      <PageHead title="Issuer desk" index="04 / Issuer desk">
        {issuerSelf && (
          <p data-reveal="up">
            Signed in as <strong>{issuerSelf.name}</strong>.{" "}
            {issuerSelf.active
              ? "Offers you send appear in the holder's inbox until they accept or decline."
              : "The registry has suspended this issuer. You can still withdraw offers and revoke credentials, but can't send new offers, and your credentials don't verify until you're restored."}
          </p>
        )}
      </PageHead>
      <NeedsWallet why="Connect the wallet registered as an issuer.">
        {profile === undefined ? (
          <Skeleton kind="rows" />
        ) : !issuerSelf ? (
          <Empty title="This address isn't a registered issuer" art={address && <EmptyMark inputs={identityInputs(address)} caption="Not in the registry" />}>
            <p>
              Ask the registry admin to register <span className="mono">{address}</span>.
              {stats && (
                <>
                  {" "}
                  The current admin is <Addr a={stats.admin} full />.
                </>
              )}
            </p>
          </Empty>
        ) : (
          <div className={`issuer-grid${issuerSelf.active ? "" : " is-single"}`} data-reveal="up">
            {issuerSelf.active && <OfferForm />}
            <Issued />
          </div>
        )}
      </NeedsWallet>
    </section>
  );
}

const SUGGESTED = ["hackathon.builder", "dao.contributor", "course.completed"];

async function sha256File(f: File): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", await f.arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function OfferForm() {
  const { net, startTx, address, issuerSelf } = useApp();
  const [subject, setSubject] = useState("");
  const [kind, setKind] = useState("hackathon.builder");
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [hash, setHash] = useState("");
  const [hashing, setHashing] = useState(false);
  const [expiry, setExpiry] = useState("");
  const [recipient, setRecipient] = useState<{ state: "idle" | "checking" | "ok" | "none" | "err"; name?: string }>({ state: "idle" });
  // the sandbox tour fills the offer in
  useDraft("offer", (v) => {
    setSubject(v.subject ?? "");
    setKind(v.kind ?? "hackathon.builder");
    setTitle(v.title ?? "");
    setDesc(v.desc ?? "");
  });

  useEffect(() => {
    if (!isAddress(subject)) {
      setRecipient({ state: "idle" });
      return;
    }
    let live = true;
    setRecipient({ state: "checking" });
    api
      .profile(net, subject.trim())
      .then((p) => live && setRecipient(p ? { state: "ok", name: p.displayName } : { state: "none" }))
      .catch(() => live && setRecipient({ state: "err" }));
    return () => {
      live = false;
    };
  }, [subject, net]);

  const expiresAt = expiry ? Math.floor(new Date(expiry + "T23:59:59").getTime() / 1000) : 0;
  const errs = {
    subject:
      subject && !isAddress(subject)
        ? "Enter a g1… address."
        : subject.trim() === address
          ? "You can't issue to your own address."
          : recipient.state === "none"
            ? "This address has no passport yet. They need to create one first."
            : null,
    kind: kind && (!KIND_RE.test(kind) || kind.length < 3 || kind.length > 64) ? "Lowercase letters and digits, joined by . - or _" : null,
    title: runeLen(title) > 64 ? "Up to 64 characters." : hasControl(title) ? "Use a single line." : null,
    desc: runeLen(desc) > 300 ? "Up to 300 characters." : hasControl(desc) ? "Use a single line." : null,
    hash: hash && !/^(0x)?[0-9a-fA-F]{64}$/.test(hash.trim()) ? "A SHA-256 digest is 64 hex characters." : null,
    expiry: expiry && expiresAt <= Date.now() / 1000 ? "Pick a future date." : null,
  };
  const ready =
    recipient.state === "ok" && subject.trim() !== address && !Object.values(errs).some(Boolean) && runeLen(title) > 0 && runeLen(desc) > 0 && kind.length >= 3;

  return (
    <form
      className="form panel"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        startTx({
          title: "Send offer",
          next: { label: "Open their passport", href: `#/u/${subject.trim()}` },
          summary: `${recipient.name} will find “${title.trim()}” in their inbox. It only reaches their passport if they accept it.`,
          verb: "Offer sent",
          preview: <Seal inputs={{ kind, issuer: address ?? "", record: "next", holder: subject.trim() }} tone="pending" wire size={112} />,
          call: calls.offer(subject.trim(), kind, title.trim(), desc.trim(), hash.trim().toLowerCase().replace(/^0x/, ""), expiresAt),
          details: [
            ["To", recipient.name ?? subject.trim()],
            ["Kind", kind],
            ["Expires", expiresAt ? fmtDate(expiresAt) : "Never"],
          ],
          onConfirmed: () => {
            setSubject("");
            setTitle("");
            setDesc("");
            setHash("");
            setExpiry("");
          },
        });
      }}
    >
      <div className="offer-preview">
        <Seal
          inputs={{ kind: KIND_RE.test(kind) && kind.length >= 3 ? kind : "your.kind", issuer: address ?? "", record: "next", holder: isAddress(subject) ? subject.trim() : "?" }}
          tone="pending"
          wire
          size={132}
        />
        <div>
          <h2 data-reveal="lines">New offer</h2>
          <p className="dim small">
            This outline is how it arrives in {recipient.name ? `${recipient.name}'s` : "the holder's"} inbox. It's drawn solid once they accept.
            {issuerSelf ? ` Issued as ${issuerSelf.name}.` : ""}
          </p>
        </div>
      </div>
      <Field
        label="Recipient address"
        error={errs.subject}
        hint={recipient.state === "ok" ? `Passport found: ${recipient.name}` : recipient.state === "checking" ? "Checking passport…" : "The holder must already have a passport."}
      >
        <input id="offer-recipient" className="mono" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="g1…" spellCheck={false} autoComplete="off" />
      </Field>
      <Field label="Credential kind" error={errs.kind} hint="Verifiers match on this exact slug.">
        <input className="mono" value={kind} onChange={(e) => setKind(e.target.value.toLowerCase())} list="kinds" spellCheck={false} />
        <datalist id="kinds">
          {SUGGESTED.map((k) => (
            <option key={k} value={k} />
          ))}
        </datalist>
      </Field>
      <Field label="Title" error={errs.title} count={[runeLen(title), 64]}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Hackathon Builder" />
      </Field>
      <Field label="Public description" error={errs.desc} count={[runeLen(desc), 300]} hint="Shown on the holder's passport. Don't include private data.">
        <textarea rows={3} value={desc} onChange={(e) => setDesc(e.target.value.replace(/\n/g, " "))} />
      </Field>
      <details className="more" open={!!hash || !!expiry}>
        <summary>Evidence and expiry (optional)</summary>
      <Field label="Evidence hash (optional)" error={errs.hash} hint="Pick a file to hash it in your browser. The file itself is never uploaded.">
        <div className="hash-row">
          <input className="mono" value={hash} onChange={(e) => setHash(e.target.value)} placeholder="sha-256 hex" spellCheck={false} />
          <label className="btn small file-btn">
            {hashing ? "Hashing…" : "Hash a file"}
            <input
              type="file"
              className="sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setHashing(true);
                try {
                  setHash(await sha256File(f));
                } finally {
                  setHashing(false);
                  e.target.value = "";
                }
              }}
            />
          </label>
        </div>
      </Field>
      <Field label="Expiry date (optional)" error={errs.expiry} hint="Leave empty for a credential that doesn't expire.">
        <input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
      </Field>
      </details>
      <div className="form-actions">
        <button className="btn primary" disabled={!ready}>
          Send offer
        </button>
      </div>
    </form>
  );
}

type IssuedFilter = "all" | "pending" | "valid" | "closed";

function Issued() {
  const { net, address, startTx, stats, issuerSelf } = useApp();
  const [tab, setTab] = useState<"list" | "activity">("list");
  const [filter, setFilter] = useState<IssuedFilter>("all");
  const [names, setNames] = useState<Record<string, string>>({});
  const recs = useLoad(() => all((c) => api.issued(net, address!, c, 50)), [net, address]);
  const records = recs.data ?? [];

  // Show holders by their passport name, not by address.
  useEffect(() => {
    const missing = [...new Set(records.map((r) => r.subject))].filter((a) => !(a in names));
    if (!missing.length) return;
    let live = true;
    Promise.all(missing.map((a) => api.profile(net, a).then((p) => [a, p?.displayName ?? ""] as const).catch(() => [a, ""] as const))).then(
      (pairs) => live && setNames((n) => ({ ...n, ...Object.fromEntries(pairs) })),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [records, net]);

  const groupOf = (a: Attestation): IssuedFilter => {
    const t = displayState(a).tone;
    return t === "pending" ? "pending" : t === "valid" ? "valid" : "closed";
  };
  const counts = { all: records.length, pending: 0, valid: 0, closed: 0 };
  records.forEach((r) => counts[groupOf(r)]++);
  const shown = filter === "all" ? records : records.filter((r) => groupOf(r) === filter);

  function act(a: Attestation) {
    const details: [string, string][] = [
      ["Holder", names[a.subject] || shortAddr(a.subject)],
      ["Record", `${a.id}`],
    ];
    if (a.status === "Pending")
      startTx({
        title: "Withdraw",
        summary: `The offer of “${a.title}” will be withdrawn from the holder's inbox. They won't be able to accept it.`,
        verb: "Offer withdrawn",
        call: calls.cancel(a.id),
        details,
      });
    else
      startTx({
        title: "Revoke",
        summary: `“${a.title}” will stop verifying everywhere, for good. It stays on the holder's passport marked as revoked. This can't be undone; you'd have to issue a new one.`,
        verb: "Credential revoked",
        call: calls.revoke(a.id),
        danger: true,
        details,
        preview: <SealFor a={{ ...a, reason: "revoked", valid: false }} size={112} ghost={false} />,
      });
  }

  return (
    <section className="issued">
      <div className="section-head">
        <h2 data-reveal="lines">Issued by you</h2>
        <div className="seg" role="group" aria-label="View">
          <button className={tab === "list" ? "on" : ""} aria-pressed={tab === "list"} onClick={() => setTab("list")}>
            Records
          </button>
          <button className={tab === "activity" ? "on" : ""} aria-pressed={tab === "activity"} onClick={() => setTab("activity")}>
            Activity
          </button>
        </div>
      </div>
      {recs.loading && !recs.data ? (
        <Skeleton kind="rows" />
      ) : recs.error ? (
        <ErrorNote message={recs.error} />
      ) : !records.length ? (
        <Empty
          title="Nothing issued yet"
          art={<EmptyMark inputs={{ kind: "first.offer", issuer: address ?? "", record: 1, holder: "anyone" }} caption="No. 0001 · not issued" />}
        >
          <p>Your first offer will appear here, with its status as the holder responds.</p>
          {issuerSelf?.active && (
            <button
              className="btn"
              onClick={() => {
                const f = document.getElementById("offer-recipient");
                f?.scrollIntoView({ behavior: "smooth", block: "center" });
                f?.focus({ preventScroll: true });
              }}
            >
              Write the first offer
            </button>
          )}
        </Empty>
      ) : tab === "activity" ? (
        <Ledger records={records} now={stats?.now ?? Date.now() / 1000} perspective="issuer" />
      ) : (
        <>
          <div className="filters" role="group" aria-label="Filter records">
            {(
              [
                ["all", "All"],
                ["pending", "Awaiting holder"],
                ["valid", "Valid"],
                ["closed", "Closed"],
              ] as [IssuedFilter, string][]
            ).map(([f, label]) => (
              <button key={f} className={`filter${filter === f ? " on" : ""}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {label} <span className="filter-n">{counts[f]}</span>
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <p className="dim">Nothing in this group.</p>
          ) : (
            <ul className="rows" data-reveal="stagger">
              {shown.map((a) => {
                const canAct = a.status === "Pending" || a.status === "Active";
                return (
                  <li key={a.id} className="row">
                    <SealFor a={a} size={56} />
                    <div className="row-main">
                      <a href={`#/a/${a.id}`} className="row-title">
                        {a.title}
                      </a>
                      <span className="row-sub">
                        to {names[a.subject] ? <a href={`#/u/${a.subject}`}>{names[a.subject]}</a> : <Addr a={a.subject} />}
                        <span className="mono kind">{a.kind}</span>
                      </span>
                    </div>
                    <div className="row-status">
                      <StatusPill a={a} />
                      <span className="dim">{fmtDate(a.revokedAt || a.closedAt || a.acceptedAt || a.offeredAt)}</span>
                    </div>
                    <div className="row-act">
                      {canAct ? (
                        <button className={`btn small${a.status === "Active" ? " danger" : ""}`} onClick={() => act(a)}>
                          {a.status === "Pending" ? "Withdraw" : "Revoke"}
                        </button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
