import { useMemo } from "react";
import { playStamp } from "../components/Motion";
import { SealFor, identityInputs, inputsOf } from "../components/Seal";
import { Addr, Empty, EmptyMark, ErrorNote, NeedsWallet, PageHead, Skeleton } from "../components/ui";
import { all, api, calls, type Attestation } from "../lib/api";
import { fmtDate, relTime } from "../lib/format";
import { freshStamp, useApp, useLoad } from "../state";

function useHeld() {
  const { net, address, health } = useApp();
  return useLoad(
    () => (address && health.state === "ok" ? all((c) => api.held(net, address, c, 50)) : Promise.resolve([] as Attestation[])),
    [net, address, health.state],
  );
}

function usePending() {
  const held = useHeld();
  const data = useMemo(() => held.data?.filter((a) => a.status === "Pending"), [held.data]);
  const stamped = useMemo(() => held.data?.filter((a) => a.acceptedAt > 0) ?? [], [held.data]);
  return { ...held, data, stamped };
}

export function usePendingCount(): number {
  const { data } = usePending();
  return (data ?? []).filter((a) => a.reason === "pending").length;
}

export function Inbox() {
  return (
    <section className="page">
      <PageHead title="Inbox" index="02 / Inbox">
        <p data-reveal="lines">Offers wait here as outlines until you decide. Stamping draws the credential into your public passport. Declining closes the offer for good.</p>
      </PageHead>
      <NeedsWallet why="Connect the wallet that holds your passport to see offers sent to it.">
        <InboxList />
      </NeedsWallet>
    </section>
  );
}

function InboxList() {
  const { startTx, profile, address } = useApp();
  const { data, error, loading, stamped } = usePending();
  if (profile === null)
    return (
      <Empty title="No passport yet" art={address && <EmptyMark inputs={identityInputs(address)} caption="Unclaimed · your mark" />}>
        <p>Issuers can only send offers to addresses with a passport. Yours takes one signature.</p>
        <a className="btn primary" href="#/passport">
          Create your passport
        </a>
      </Empty>
    );
  if (loading && !data) return <Skeleton kind="rows" rows={2} />;
  if (error) return <ErrorNote message={error} />;
  if (!data?.length)
    return (
      <Empty
        title="No offers waiting"
        art={<EmptyMark inputs={{ kind: "your.next.mark", issuer: address ?? "", record: 0, holder: address ?? "" }} caption="Place for your next mark" />}
      >
        <p>Share your address with an issuer. Their offer lands here, as an outline, until you accept or decline it.</p>
        {address && <Addr a={address} full />}
      </Empty>
    );
  const waiting = data.filter((a) => a.reason === "pending").length;
  return (
    <div className="inbox">
      <ol className="offers" data-reveal="stagger">
        {data.map((a) => {
          const expired = a.reason === "expired";
          const suspended = a.reason === "issuer_suspended" || !a.issuerActive;
          const details: [string, string][] = [
            ["Kind", a.kind],
            ["Issuer", a.issuerName || "Unregistered issuer"],
          ];
          return (
            <li key={a.id} className="offer">
              <div className="offer-seal">
                <SealFor a={a} size={168} ghost />
              </div>
              <div className="offer-body">
                <p className="offer-no mono">
                  Offer No. {a.id} · {fmtDate(a.offeredAt)}
                </p>
                <h2>{a.title}</h2>
                <p className="offer-from">
                  From <strong>{a.issuerName || "an unregistered issuer"}</strong> <Addr a={a.issuer} />
                  {suspended && <span className="status tone-warn">Issuer suspended</span>}
                </p>
                {a.description && <p className="offer-desc">{a.description}</p>}
                <dl className="facts facts-inline">
                  <div>
                    <dt>Kind</dt>
                    <dd className="mono">{a.kind}</dd>
                  </div>
                  <div>
                    <dt>Expires</dt>
                    <dd>
                      {a.expiresAt ? fmtDate(a.expiresAt) : "Never"}
                      {a.expiresAt > 0 && !expired && a.expiresAt - Date.now() / 1000 < 7 * 86400 && (
                        <span className="status tone-warn soon">Expires {relTime(a.expiresAt)}</span>
                      )}
                    </dd>
                  </div>
                  {a.evidenceHash && (
                    <div className="wide">
                      <dt>Evidence hash</dt>
                      <dd className="mono hash">{a.evidenceHash}</dd>
                    </div>
                  )}
                </dl>
                {expired && <p className="notice warn">This offer expired before you accepted it. Ask the issuer for a new one.</p>}
                {suspended && !expired && <p className="notice warn">The registry has suspended this issuer, so the offer can't be accepted right now.</p>}
              </div>
              <div className="offer-actions">
                <button
                  className="btn primary"
                  disabled={expired || suspended}
                  onClick={() =>
                    startTx({
                      title: "Stamp into passport",
                      summary: `“${a.title}” from ${a.issuerName || "this issuer"} will be stamped into your public passport, where anyone can see and verify it.`,
                      verb: "Stamped into your passport",
                      call: calls.accept(a.id),
                      next: { label: "See it in your passport", href: "#/passport" },
                      onConfirmed: () => {
                        freshStamp.set(a.id);
                        playStamp({ inputs: inputsOf(a), line: `${a.title} · No. ${String(a.id).padStart(4, "0")} · now in your passport` });
                      },
                      details: details.slice(0, 2),
                      preview: <SealFor a={{ ...a, reason: "valid", valid: true }} size={112} ghost={false} />,
                    })
                  }
                >
                  Stamp into passport
                </button>
                <button
                  className="btn"
                  onClick={() =>
                    startTx({
                      title: "Decline",
                      summary: `“${a.title}” from ${a.issuerName || "this issuer"} will be closed for good. It won't appear in your passport.`,
                      verb: "Offer declined",
                      call: calls.decline(a.id),
                      details: details.slice(0, 2),
                      preview: <SealFor a={a} size={112} ghost />,
                    })
                  }
                >
                  Decline
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      <aside className="inbox-aside" aria-label="Your marks">
        <p className="aside-title">Your marks</p>
        <ul className="mini-marks">
          {stamped.map((a) => (
            <li key={a.id} title={a.title}>
              <SealFor a={a} size={64} />
            </li>
          ))}
          {Array.from({ length: waiting }, (_, i) => (
            <li key={`w${i}`} className="mini-slot" aria-hidden="true" />
          ))}
        </ul>
        <p className="dim small">Each dashed place is an offer waiting here. Stamping fills it; declining removes it.</p>
      </aside>
    </div>
  );
}
