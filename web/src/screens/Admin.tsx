import { useState } from "react";
import { IdentitySeal, SealFor } from "../components/Seal";
import { Addr, Empty, EmptyMark, ErrorNote, Field, PageHead, Skeleton, hasControl, runeLen } from "../components/ui";
import { api, calls, isAddress, type Issuer } from "../lib/api";
import { REALM } from "../lib/config";
import { displayState, fmtDate } from "../lib/format";
import { useApp, useLoad } from "../state";

export function Admin() {
  const { isAdmin, stats, net } = useApp();
  const [cursor, setCursor] = useState("");
  const [trail, setTrail] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const list = useLoad(() => api.issuers(net, cursor, 20), [net, cursor]);
  const items = list.data?.items ?? [];

  return (
    <section className="page">
      <PageHead
        title="Issuer registry"
        index="05 / Registry"
        aside={
          isAdmin && !adding ? (
            <button className="btn primary" onClick={() => setAdding(true)}>
              Register an issuer
            </button>
          ) : undefined
        }
      >
        <p>
          Who may issue ProofPass credentials. Suspending an issuer keeps its records but makes them fail verification until it's
          restored.
        </p>
      </PageHead>
      {stats && (
        <p className="admin-line">
          Registry admin <Addr a={stats.admin} />
          {isAdmin ? <span className="dim"> (that's you)</span> : <span className="dim"> Only this address can admit or suspend issuers.</span>}
        </p>
      )}
      {isAdmin && adding && <RegisterForm onClose={() => setAdding(false)} />}

      {list.loading && !list.data ? (
        <Skeleton kind="rows" rows={2} />
      ) : list.error ? (
        <ErrorNote message={list.error} />
      ) : !items.length ? (
        <Empty title="No issuers yet" art={<EmptyMark inputs={{ kind: "issuer", issuer: REALM, record: 1, holder: "first" }} caption="Place for issuer No. 1" />}>
          {isAdmin && <p>Register the first one to let it send credentials.</p>}
        </Empty>
      ) : (
        <>
          <ul className="rows registry" data-reveal="stagger">
            {items.map((i) => (
              <IssuerRow key={i.address} i={i} canEdit={isAdmin} />
            ))}
          </ul>
          {(trail.length > 0 || list.data?.next) && (
            <div className="pager">
              <button
                className="btn small"
                disabled={!trail.length}
                onClick={() => {
                  const t = [...trail];
                  setCursor(t.pop() ?? "");
                  setTrail(t);
                }}
              >
                Previous
              </button>
              <button
                className="btn small"
                disabled={!list.data?.next}
                onClick={() => {
                  setTrail([...trail, cursor]);
                  setCursor(list.data!.next);
                }}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** How many of an issuer's latest marks its entry shows. */
const ENTRY_MARKS = 8;

function IssuerRow({ i, canEdit }: { i: Issuer; canEdit: boolean }) {
  const { startTx, net } = useApp();
  // the list comes oldest first; the entry shows the newest few, newest on the left
  const sent = useLoad(() => api.issued(net, i.address, 0, 50), [net, i.address, i.issued]);
  const latest = (sent.data?.items ?? []).slice(-ENTRY_MARKS).reverse();
  const site = i.website.replace(/^https:\/\//, "").replace(/\/$/, "");
  return (
    <li className={`row iss-entry${i.active ? "" : " is-off"}`}>
      <span className="iss-seal">
        <IdentitySeal address={i.address} size={88} initial={i.name} draw={false} />
      </span>
      <div className="iss-main">
        <h2 className="iss-name">{i.name}</h2>
        <p className="row-sub">
          <Addr a={i.address} />
          {i.website && (
            <a href={i.website} target="_blank" rel="noreferrer noopener">
              {site}
            </a>
          )}
        </p>
        <div className="iss-sent">
          {latest.length > 0 && (
            <ol className="iss-marks" aria-label={`Latest marks from ${i.name}`}>
              {latest.map((a) => (
                <li key={a.id}>
                  <a href={`#/a/${a.id}`} title={`No. ${a.id}: ${a.title}, ${displayState(a).label}`} aria-label={`Record No. ${a.id}, ${a.title}, ${displayState(a).label}`}>
                    <SealFor a={a} size={40} />
                  </a>
                </li>
              ))}
            </ol>
          )}
          <span className="iss-count">
            {i.issued === 0 ? "Nothing sent yet" : `${i.issued} ${i.issued === 1 ? "offer" : "offers"} sent`} · on the register since{" "}
            {fmtDate(i.registeredAt)}
          </span>
        </div>
      </div>
      <div className="iss-side">
        <span className={`status tone-${i.active ? "valid" : "warn"}`}>{i.active ? "Admitted" : "Suspended"}</span>
        {canEdit && (
          <button
            className={`btn small${i.active ? " danger" : ""}`}
            onClick={() =>
              startTx({
                title: i.active ? "Suspend" : "Restore",
                summary: i.active
                  ? `${i.name} will stop being able to send offers, and every credential it issued will fail verification until you restore it. No records are deleted.`
                  : `${i.name} will be admitted again. Its unrevoked, unexpired credentials start verifying again straight away.`,
                verb: i.active ? "Issuer suspended" : "Issuer restored",
                call: calls.setIssuerActive(i.address, !i.active),
                danger: i.active,
                details: [["Issuer", i.name]],
              })
            }
          >
            {i.active ? "Suspend" : "Restore"}
          </button>
        )}
      </div>
    </li>
  );
}

function RegisterForm({ onClose }: { onClose: () => void }) {
  const { startTx } = useApp();
  const [addr, setAddr] = useState("");
  const [name, setName] = useState("");
  const [site, setSite] = useState("");
  const errs = {
    addr: addr && !isAddress(addr) ? "Enter a g1… address." : null,
    name: runeLen(name) > 64 ? "Up to 64 characters." : hasControl(name) ? "Use a single line." : null,
    site: site && !/^https:\/\/[A-Za-z0-9][A-Za-z0-9\-._~:/?#@!$&+,;=%]*$/.test(site.trim()) ? "Use a plain https:// link." : null,
  };
  const ok = isAddress(addr) && runeLen(name) > 0 && !Object.values(errs).some(Boolean);
  return (
    <form
      className="form panel register"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        startTx({
          title: "Register issuer",
          next: { label: "Open issuer list", href: "#/admin" },
          summary: `${name.trim()} will be admitted to issue ProofPass credentials from this address.`,
          verb: "Issuer registered",
          call: calls.registerIssuer(addr.trim(), name.trim(), site.trim()),
          details: [
            ["Address", addr.trim()],
            ["Website", site.trim() || "None"],
          ],
          onConfirmed: () => {
            setAddr("");
            setName("");
            setSite("");
            onClose();
          },
        });
      }}
    >
      <div className="form-head">
        <h2 data-reveal="lines">Register an issuer</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close form">
          ×
        </button>
      </div>
      <Field label="Issuer address" error={errs.addr}>
        <input className="mono" value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="g1…" spellCheck={false} />
      </Field>
      <Field label="Organization name" error={errs.name} count={[runeLen(name), 64]}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Gnome Tavern Hackathon" />
      </Field>
      <Field label="Website (optional)" error={errs.site}>
        <input value={site} onChange={(e) => setSite(e.target.value)} placeholder="https://" />
      </Field>
      <div className="form-actions">
        <button className="btn primary" disabled={!ok}>
          Register issuer
        </button>
      </div>
    </form>
  );
}
