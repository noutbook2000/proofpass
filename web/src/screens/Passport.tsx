import { useMemo, useState, type ReactNode } from "react";
import { Dropdown } from "../components/Dropdown";
import { Ledger } from "../components/Ledger";
import { Words } from "../components/Motion";
import { IdentitySeal, SealFor, identityInputs } from "../components/Seal";
import { Addr, CopyButton, Empty, EmptyMark, ErrorNote, Field, Loading, NeedsWallet, Skeleton, StatusPill, hasControl, lastDate, runeLen } from "../components/ui";
import { all, api, calls, isAddress, type Attestation, type Profile } from "../lib/api";
import { REALM, gnowebUrl } from "../lib/config";
import { displayState, fmtDate, shortAddr } from "../lib/format";
import { freshStamp, useApp, useLoad } from "../state";
import { useDraft } from "../lib/tour";

export function MyPassport() {
  const { address, profile } = useApp();
  return (
    <section className="page">
      <NeedsWallet why="Connect a wallet to open your passport. Reading other people's passports doesn't need one.">
        {profile === undefined ? (
          <Loading label="Looking up your passport" />
        ) : profile === null ? (
          <CreateProfile />
        ) : (
          <PassportView address={address!} own />
        )}
      </NeedsWallet>
    </section>
  );
}

export function PublicPassport({ address }: { address: string }) {
  if (!isAddress(address)) {
    return (
      <section className="page">
        <Empty title="Not a Gno address">
          <p>
            “{address.slice(0, 60)}” isn't a valid g1 address. <a href="#/">Search again</a>
          </p>
        </Empty>
      </section>
    );
  }
  return (
    <section className="page">
      <PassportView address={address} own={false} />
    </section>
  );
}

function ProfileForm({ initial, onCancel }: { initial?: Profile; onCancel?: () => void }) {
  const { startTx } = useApp();
  const [name, setName] = useState(initial?.displayName ?? "");
  const [bio, setBio] = useState(initial?.bio ?? "");
  // the sandbox tour fills a new passport in (never an edit)
  useDraft("profile", (v) => {
    if (initial) return;
    setName(v.name ?? "");
    setBio(v.bio ?? "");
  });
  const nameErr = runeLen(name) === 0 ? null : runeLen(name) > 48 ? "Up to 48 characters." : hasControl(name) ? "Use a single line." : null;
  const bioErr = runeLen(bio) > 160 ? "Up to 160 characters." : hasControl(bio) ? "Use a single line." : null;
  const ok = runeLen(name) > 0 && !nameErr && !bioErr;
  const editing = !!initial;
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        startTx({
          title: editing ? "Save profile" : "Create passport",
          summary: editing
            ? "Your public name and bio will be updated. Everyone who opens your passport sees the new version."
            : "A public passport will be created for this address. Only you can change it, and issuers can then send you credentials.",
          verb: editing ? "Profile saved" : "Passport created",
          call: editing ? calls.updateProfile(name.trim(), bio.trim()) : calls.createProfile(name.trim(), bio.trim()),
          details: [
            ["Display name", name.trim()],
            ["Bio", bio.trim() || "None"],
          ],
          onConfirmed: onCancel,
        });
      }}
    >
      <Field label="Display name" error={nameErr} count={[runeLen(name), 48]} hint="Public. A nickname is fine.">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={96} autoComplete="nickname" />
      </Field>
      <Field label="Bio" error={bioErr} count={[runeLen(bio), 160]} hint="Optional and public. Don't include contact details or anything private.">
        <input value={bio} onChange={(e) => setBio(e.target.value)} maxLength={320} />
      </Field>
      <div className="form-actions">
        {onCancel && (
          <button type="button" className="btn ghost" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button className="btn primary" disabled={!ok}>
          {editing ? "Save profile" : "Create passport"}
        </button>
      </div>
    </form>
  );
}

function CreateProfile() {
  const { address } = useApp();
  return (
    <div className="create">
      <div className="create-copy">
        <h1 className="phead-title" data-reveal="words">
          <Words text="Create your passport" />
        </h1>
        <p className="lede" data-reveal="lines">
          One passport per address. It holds only a display name and a short bio, both public. Issuers can only send credentials to addresses
          that have a passport.
        </p>
        <ProfileForm />
      </div>
      {address && (
        <figure className="create-seal" data-reveal="seal">
          <IdentitySeal address={address} size={320} rim />
          <figcaption>
            <span className="mono">{address}</span>
            Your mark is drawn from your address. It's the same everywhere your passport is opened.
          </figcaption>
        </figure>
      )}
    </div>
  );
}

type MarkFilter = "all" | "valid" | "void";
const MARK_FILTERS: [MarkFilter, string][] = [
  ["all", "All"],
  ["valid", "Valid"],
  ["void", "No longer valid"],
];

export function PassportView({ address, own }: { address: string; own: boolean }) {
  const { net, stats } = useApp();
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [show, setShow] = useState<MarkFilter>("all");
  const [from, setFrom] = useState("");
  const [copied, setCopied] = useState(false);
  const [fresh] = useState(() => (own ? freshStamp.take() : null));
  const prof = useLoad(() => api.profile(net, address), [net, address]);
  const recs = useLoad(() => all((c) => api.held(net, address, c, 50)), [net, address]);
  const now = stats?.now ?? Math.floor(Date.now() / 1000);
  const records = recs.data ?? [];
  // Only what the holder accepted is drawn. Offers live in the inbox until then.
  const stamped = useMemo(() => records.filter((a) => a.acceptedAt > 0), [records]);
  const pending = records.filter((a) => a.reason === "pending").length;
  // filters for the marks: by status, and by issuer once there's more than one
  const issuers = useMemo(() => {
    const m = new Map<string, string>();
    stamped.forEach((a) => m.has(a.issuer) || m.set(a.issuer, a.issuerName || shortAddr(a.issuer)));
    return [...m].map(([value, label]) => ({ value, label }));
  }, [stamped]);
  const issuer = issuers.some((i) => i.value === from) ? from : "";
  const byIssuer = issuer ? stamped.filter((a) => a.issuer === issuer) : stamped;
  const counts = { all: byIssuer.length, valid: byIssuer.filter((a) => a.valid).length, void: byIssuer.filter((a) => !a.valid).length };
  const shown = show === "all" ? byIssuer : byIssuer.filter((a) => a.valid === (show === "valid"));
  const filtered = show !== "all" || !!issuer;
  const picked = shown.find((a) => a.id === open) ?? null;

  if (prof.loading && !prof.data) return <Skeleton kind="book" />;
  if (prof.error) return <ErrorNote message={prof.error} />;
  if (!prof.data)
    return (
      <Empty title="No passport at this address" art={<EmptyMark inputs={identityInputs(address)} caption="Unclaimed" />}>
        <p>
          <span className="mono">{address}</span> hasn't created a ProofPass profile on {net.label}.
        </p>
      </Empty>
    );

  const p = prof.data;
  const validCount = recs.data ? records.filter((a) => a.valid).length : null;
  const ended = stamped.filter((a) => !a.valid).length;
  const publicLink = `${window.location.origin}${window.location.pathname}#/u/${address}`;

  return (
    <div className="dossier">
      <header className="dossier-head">
        <div className="dossier-id" data-reveal="seal">
          <IdentitySeal address={address} size={260} initial={p.displayName} rim />
        </div>
        <div className="dossier-main">
          <h1 className="holder-name" data-reveal="words">
            <Words text={p.displayName} />
          </h1>
          {p.bio && (
            <p className="holder-bio" data-reveal="up">
              {p.bio}
            </p>
          )}
          <div className="dossier-actions" data-reveal="up">
            <Addr a={address} />
            <button
              className="btn small"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(publicLink);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1600);
                } catch {
                  /* clipboard refused */
                }
              }}
            >
              {copied ? "Link copied" : "Copy public link"}
            </button>
            {net.gnoweb && (
              <a className="btn small" href={gnowebUrl(net, REALM, `u/${address}`)} target="_blank" rel="noreferrer">
                View on gnoweb
              </a>
            )}
            {own && (
              <button className="btn small" onClick={() => setEditing((e) => !e)} aria-expanded={editing}>
                Edit profile
              </button>
            )}
          </div>
        </div>
      </header>

      {own && editing && (
        <div className="edit-sheet">
          <ProfileForm initial={p} onCancel={() => setEditing(false)} />
        </div>
      )}

      {recs.data && (
        <div className="pass-data" data-reveal="up">
          <dl className="pass-fields" aria-label="Passport data">
            <div>
              <dt>Marks</dt>
              <dd>
                {validCount ?? 0} valid
                {ended > 0 && <span className="pf-dim">, {ended} void</span>}
              </dd>
            </div>
            <div>
              <dt>{own ? "Inbox" : "Offers"}</dt>
              <dd>{pending === 0 ? "Nothing waiting" : `${pending} waiting`}</dd>
            </div>
            <div>
              <dt>Holder since</dt>
              <dd>{fmtDate(p.createdAt)}</dd>
            </div>
            <div>
              <dt>Kept by</dt>
              <dd className="mono pf-realm">{REALM}</dd>
            </div>
          </dl>
        </div>
      )}

      <section className="marks-sec" aria-labelledby="marks-h">
        <div className="sec-head">
          <h2 id="marks-h" data-reveal="lines">Marks</h2>
          {own && pending > 0 && (
            <a className="waiting" href="#/inbox">
              <span className="waiting-n">{pending}</span>
              {pending === 1 ? "offer waiting for you" : "offers waiting for you"}
              <span aria-hidden="true">→</span>
            </a>
          )}
        </div>
        {recs.loading && !recs.data ? (
          <Skeleton kind="rows" rows={2} />
        ) : recs.error ? (
          <ErrorNote message={recs.error} />
        ) : stamped.length === 0 && !(own && pending) ? (
          <Empty title="No marks yet" art={<EmptyMark inputs={{ kind: "first.mark", issuer: REALM, record: 1, holder: address }} caption="Place for mark No. 1" />}>
            <p>{own ? "Accepted credentials are drawn here. Share your address with an issuer; their offer waits in your inbox." : "This holder hasn't accepted any credentials."}</p>
            {own && (
              <a className="btn" href="#/inbox">
                Open the inbox
              </a>
            )}
          </Empty>
        ) : (
          <>
            {stamped.length > 1 && (
              <div className="filters mark-filters" role="group" aria-label="Filter marks">
                {MARK_FILTERS.map(([f, label]) => (
                  <button key={f} className={`filter${show === f ? " on" : ""}`} aria-pressed={show === f} onClick={() => setShow(f)}>
                    {label} <span className="filter-n">{counts[f]}</span>
                  </button>
                ))}
                {issuers.length > 1 && (
                  <Dropdown className="mark-issuer" label="Issuer" align="right" value={issuer} onChange={setFrom} options={[{ value: "", label: "All issuers" }, ...issuers]} />
                )}
              </div>
            )}
            {shown.length === 0 ? (
              <p className="dim marks-none">No marks in this group.</p>
            ) : (
              <ul className="marks" data-reveal="stagger">
                {shown.map((a) => {
                  const selected = open === a.id;
                  return (
                    <li key={a.id} className={`mark tone-${displayState(a).tone}${selected ? " on" : ""}${a.id === fresh ? " fresh" : ""}`}>
                      <button className="mark-btn" onClick={() => setOpen(selected ? null : a.id)} aria-expanded={selected}>
                        <span className="mark-seal">
                          <SealFor a={a} size={176} />
                        </span>
                        <span className="mark-title">{a.title}</span>
                        <span className="mark-by">{a.issuerName || "Unregistered issuer"}</span>
                        <span className="mark-meta">
                          <StatusPill a={a} />
                          <span className="mono">{lastDate(a)}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
                {own &&
                  !filtered &&
                  Array.from({ length: pending }, (_, i) => (
                    <li key={`w${i}`} className="mark-slot">
                      <a href="#/inbox">
                        <span className="slot-ring" aria-hidden="true" />
                        <span>Waiting in your inbox</span>
                      </a>
                    </li>
                  ))}
              </ul>
            )}
          </>
        )}

        {picked && (
          <section className="mark-detail" aria-live="polite" aria-label={`${picked.title} details`}>
            <div className="mark-detail-seal">
              <SealFor a={picked} size={240} />
            </div>
            <div className="mark-detail-body">
              <div className="mark-detail-head">
                <div>
                  <p>
                    <StatusPill a={picked} /> <span className="dim">from {picked.issuerName || "an unregistered issuer"}</span>
                  </p>
                  <h3>{picked.title}</h3>
                </div>
                <button className="icon-btn" onClick={() => setOpen(null)} aria-label="Close details">
                  ×
                </button>
              </div>
              <RecordDetail a={picked} />
            </div>
          </section>
        )}
      </section>

      {records.length > 0 && (
        <section aria-labelledby="hist-h" className="history">
          <div className="sec-head">
            <h2 id="hist-h" data-reveal="lines">History</h2>
          </div>
          <Ledger records={records} now={now} perspective="holder" />
        </section>
      )}
    </div>
  );
}

export function RecordDetail({ a, standalone = false }: { a: Attestation; standalone?: boolean }) {
  const { net } = useApp();
  const verify = `#/verify?subject=${a.subject}&issuer=${a.issuer}&kind=${encodeURIComponent(a.kind)}`;
  const facts: [string, ReactNode][] = [
    ["Kind", <span className="mono">{a.kind}</span>],
    [
      "Issuer",
      <>
        {a.issuerName || "Unregistered issuer"} <Addr a={a.issuer} />
      </>,
    ],
    ["Offered", fmtDate(a.offeredAt)],
  ];
  if (a.acceptedAt) facts.push(["Stamped", fmtDate(a.acceptedAt)]);
  facts.push(["Expires", a.expiresAt ? fmtDate(a.expiresAt) : "Never"]);
  if (a.revokedAt) facts.push(["Revoked", fmtDate(a.revokedAt)]);
  if (a.closedAt) facts.push([a.status === "Declined" ? "Declined" : "Withdrawn", fmtDate(a.closedAt)]);
  facts.push(["Record", `No. ${a.id}`]);
  return (
    <div className="record-detail">
      {a.description && <p className="record-desc">{a.description}</p>}
      <dl className="facts">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {a.evidenceHash && (
        <div className="evidence">
          <span className="evidence-label">Evidence SHA-256</span>
          <code>{a.evidenceHash}</code>
          <CopyButton text={a.evidenceHash} label="Copy" />
          <p className="dim small">Hash a file and compare: a match proves it's the same file, not that its contents are true.</p>
        </div>
      )}
      <div className="share">
        <a className="btn small primary" href={verify}>
          Verify this credential
        </a>
        {!standalone && (
          <a className="btn small" href={`#/a/${a.id}`}>
            Open full record
          </a>
        )}
        {net.gnoweb && (
          <a className="btn small" href={gnowebUrl(net, REALM, `a/${a.id}`)} target="_blank" rel="noreferrer">
            View on gnoweb
          </a>
        )}
      </div>
    </div>
  );
}
