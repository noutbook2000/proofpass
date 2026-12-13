import { useEffect, useState } from "react";
import { Addr, CopyButton, ErrorNote, Field, Loading, PageHead } from "../components/ui";
import { Dropdown } from "../components/Dropdown";
import { Seal, SealFor } from "../components/Seal";
import { KIND_RE, REASON_TEXT, api, calls, isAddress, type Check } from "../lib/api";
import { DEMO_REALM, gnowebUrl } from "../lib/config";
import { RpcError } from "../lib/rpc";
import { useApp, useLoad } from "../state";
import { tourSignal } from "../lib/tour";
import { Words } from "../components/Motion";

export function Verify({ params }: { params: URLSearchParams }) {
  const { net, version } = useApp();
  const [subject, setSubject] = useState(params.get("subject") ?? "");
  const [kind, setKind] = useState(params.get("kind") ?? "hackathon.builder");
  const [issuer, setIssuer] = useState(params.get("issuer") ?? "");
  const [result, setResult] = useState<{ check: Check; at: string; q: [string, string, string] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const issuers = useLoad(() => api.issuers(net, "", 50), [net]);

  const ready = isAddress(subject) && isAddress(issuer) && KIND_RE.test(kind);

  async function run(s = subject, i = issuer, k = kind) {
    setBusy(true);
    setError(null);
    try {
      const check = await api.check(net, s.trim(), i.trim(), k.trim());
      setResult({ check, at: new Date().toLocaleTimeString("en-US"), q: [s.trim(), i.trim(), k.trim()] });
      tourSignal("verified", check.valid);
    } catch (e) {
      setResult(null);
      setError(e instanceof RpcError ? e.message : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (ready && params.get("subject")) run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [net]);

  // re-check after any confirmed transaction
  useEffect(() => {
    if (result) run(...result.q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  return (
    <section className="page">
      <PageHead title="Verify a credential" index="03 / Verify">
        <p data-reveal="lines">
          The same check another realm would run on-chain: is this credential active, unexpired, and from an issuer you trust that the
          registry currently admits?
        </p>
      </PageHead>
      <div className="verify" data-reveal="up">
      <form
        className="query"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) run();
        }}
      >
        <Field label="Holder address" error={subject && !isAddress(subject) ? "Enter a g1… address." : null}>
          <input className="mono" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="g1…" spellCheck={false} />
        </Field>
        <Field label="Credential kind" error={kind && !KIND_RE.test(kind) ? "Lowercase slug, e.g. hackathon.builder" : null}>
          <input className="mono" value={kind} onChange={(e) => setKind(e.target.value.toLowerCase())} spellCheck={false} />
        </Field>
        {/* not a <label>: a click inside the open list must not bounce back to the button */}
        <div className={`field${issuer && !isAddress(issuer) ? " has-error" : ""}`}>
          <span className="field-label">Trusted issuer</span>
          <Dropdown
            variant="field"
            label="Trusted issuer"
            value={issuers.data?.items.some((x) => x.address === issuer) ? issuer : ""}
            placeholder={issuer && isAddress(issuer) ? "Address below" : "Choose from the registry"}
            options={(issuers.data?.items ?? []).map((x) => ({ value: x.address, label: x.name, note: x.active ? undefined : "suspended" }))}
            onChange={setIssuer}
          />
          {issuer && !isAddress(issuer) && <span className="field-error">Enter a g1… address.</span>}
        </div>
        <button className="btn primary query-go" disabled={!ready || busy}>
          {busy ? "Checking…" : "Check"}
        </button>
        <details className="query-more">
          <summary>Paste an issuer address instead</summary>
          <input className="mono" value={issuer} onChange={(e) => setIssuer(e.target.value)} placeholder="g1…" spellCheck={false} aria-label="Issuer address" />
        </details>
      </form>

      <div className={`verdict-panel${busy ? " is-scanning" : ""}${result ? (result.check.valid ? " is-valid" : " is-invalid") : ""}`} aria-live="polite">
        {error && <ErrorNote message={error} retry={ready ? () => run() : undefined} />}
        {!result && !error && (
          <div className="vp-idle">
            <div className="vp-seal">
              <Seal inputs={{ kind: kind || "?", issuer: issuer || "?", record: "?", holder: subject || "?" }} tone="ended" wire size={220} spin={busy} />
              <span className="vp-beam" aria-hidden="true" />
            </div>
            <p>{busy ? "Reading the record on-chain…" : "Fill in the holder, the kind and the issuer you trust, then check. The answer comes back with its reason, in plain words."}</p>
          </div>
        )}
        {result && (
          <div className={`verdict ${result.check.valid ? "is-valid" : "is-invalid"}`} key={result.at}>
            <div className="vp-seal">
              {result.check.attestation ? (
                <SealFor a={result.check.attestation} size={220} ghost={false} />
              ) : (
                <Seal inputs={{ kind: result.q[2], issuer: result.q[1], record: "?", holder: result.q[0] }} tone="ended" wire size={220} />
              )}
            </div>
            <div className="verdict-text">
              <p className="verdict-word">
                <Words text={result.check.valid ? "Valid" : "Not valid"} />
              </p>
              <p className="verdict-reason">{REASON_TEXT[result.check.reason] ?? result.check.reason}</p>
              {result.check.attestation && (
                <a className="verdict-record" href={`#/a/${result.check.id}`}>
                  <strong>{result.check.attestation.title}</strong>
                  <span className="dim">
                    Record No. {result.check.id}, issued by {result.check.attestation.issuerName || "an unregistered issuer"}
                  </span>
                </a>
              )}
              <p className="dim small">
                Checked at {result.at}.
              </p>
              <CopyButton
                text={`${window.location.origin}${window.location.pathname}#/verify?subject=${result.q[0]}&issuer=${result.q[1]}&kind=${encodeURIComponent(result.q[2])}`}
                label="Copy link to this check"
              />
            </div>
          </div>
        )}
      </div>
      </div>
      <DemoRealm />
    </section>
  );
}

function DemoRealm() {
  const { net, address, startTx } = useApp();
  const policy = useLoad(() => api.demoPolicy(net), [net]);
  const access = useLoad(() => (address ? api.demoCanEnter(net, address) : Promise.resolve(null)), [net, address]);
  const [msg, setMsg] = useState("");

  return (
    <section className="demo" aria-labelledby="demo-h" data-reveal="up">
      <div>
        <h2 id="demo-h" data-reveal="lines">The same check, from another contract</h2>
        <p>
          <span className="mono">{DEMO_REALM}</span> is a separate contract. It only lets holders of a valid credential sign its
          guestbook, and it checks ProofPass itself on every call. Revoke the credential and the door closes, with no change to the
          lounge.
        </p>
        {policy.loading ? (
          <Loading />
        ) : policy.error ? (
          <p className="dim">The demo realm isn't reachable on {net.label}: {policy.error}</p>
        ) : policy.data && policy.data.issuer ? (
          <p className="dim">
            Requires <span className="mono">{policy.data.kind}</span> from <Addr a={policy.data.issuer} />. {policy.data.entries} {policy.data.entries === 1 ? "signature" : "signatures"} so far.{" "}
            {net.gnoweb && (
              <a href={gnowebUrl(net, DEMO_REALM)} target="_blank" rel="noreferrer">
                See the guestbook on gnoweb
              </a>
            )}
          </p>
        ) : (
          <p className="dim">The lounge owner hasn't chosen a trusted issuer yet.</p>
        )}
      </div>
      <div className="demo-action">
        {!address ? (
          <p className="dim">Connect a wallet to see whether you can get in.</p>
        ) : access.loading && !access.data ? (
          <Loading label="Checking your access" />
        ) : access.data ? (
          <>
            <p className={`door ${access.data.allowed ? "open" : "shut"}`}>
              {access.data.allowed ? "You can sign the guestbook." : `Access denied: ${REASON_TEXT[access.data.reason] ?? access.data.reason}`}
            </p>
            <form
              className="lookup-row"
              onSubmit={(e) => {
                e.preventDefault();
                const m = msg.trim();
                if (!m) return;
                startTx({
                  title: "Sign",
                  summary: "The lounge contract checks your credential on-chain. If it's valid, your message is added to its guestbook; if not, the transaction is refused.",
                  verb: "Guestbook signed",
                  call: calls.signGuestbook(m),
                  details: [["Message", m]],
                  onConfirmed: () => setMsg(""),
                });
              }}
            >
              <input value={msg} maxLength={140} onChange={(e) => setMsg(e.target.value)} placeholder="Say hello to fellow builders" aria-label="Guestbook message" />
              <button className="btn" disabled={!msg.trim()}>
                Sign
              </button>
            </form>
            {!access.data.allowed && <p className="dim small">You can still try: the lounge will reject the transaction on-chain.</p>}
          </>
        ) : null}
      </div>
    </section>
  );
}
