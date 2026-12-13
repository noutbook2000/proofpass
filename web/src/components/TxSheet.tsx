import { useEffect, useRef, useState } from "react";
import { useApp } from "../state";
import { lookupTx } from "../lib/rpc";
import { WalletError, extractRealmError, gnokeyCommand, hasWallet, signCall } from "../lib/wallet";
import { CopyButton } from "./ui";
import { shortAddr } from "../lib/format";
import { lockScroll } from "../lib/motion";
import { isolate } from "../lib/a11y";
import { SANDBOX } from "../lib/sandbox";

/** A real hash is worth showing (it can be looked up); the sandbox's are made up, so it shows none. */
const Hash = ({ h }: { h?: string }) => (h && !SANDBOX ? <span className="mono hash">{h}</span> : null);

type Phase =
  | { p: "review"; error?: string }
  | { p: "wallet" }
  | { p: "confirming"; hash: string; tries: number }
  | { p: "done"; hash: string; height: string }
  | { p: "failed"; hash?: string; error: string };

const STEPS = ["Review", "Sign in wallet", "Confirming on-chain", "Confirmed"];

export function TxSheet() {
  const { tx, closeTx, net, address, refresh, toast } = useApp();
  const [phase, setPhase] = useState<Phase>({ p: "review" });
  const [showCli, setShowCli] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  const busy = phase.p === "wallet" || phase.p === "confirming";

  // While open, only the sheet (and the toasts it raises) can take focus; on close, focus goes
  // back to the button that opened it, or to the page if that button is gone (an accepted offer).
  useEffect(() => {
    if (!tx) return;
    setPhase({ p: "review" });
    setShowCli(!hasWallet());
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const sheet = dialog.current;
    const release = sheet ? isolate([sheet, ...Array.from(document.querySelectorAll(".toasts"))]) : () => {};
    window.setTimeout(() => sheet?.focus(), 0);
    return () => {
      release();
      (opener?.isConnected ? opener : document.getElementById("main"))?.focus({ preventScroll: true });
    };
  }, [tx]);

  // the page behind holds still while the sheet is open
  useEffect(() => {
    lockScroll(!!tx);
    return () => lockScroll(false);
  }, [tx]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && tx && !busy) closeTx();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tx, busy, closeTx]);

  if (!tx) return null;

  const stepIndex = phase.p === "review" ? 0 : phase.p === "wallet" ? 1 : phase.p === "confirming" ? 2 : phase.p === "done" ? 3 : -1;

  async function sign() {
    if (!tx || !address) return;
    setPhase({ p: "wallet" });
    let hash: string;
    try {
      hash = await signCall(net, address, tx.call);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (e instanceof WalletError && (e.kind === "rejected" || e.kind === "network" || e.kind === "locked" || e.kind === "missing")) {
        setPhase({ p: "review", error: msg });
      } else {
        setPhase({ p: "failed", error: msg });
      }
      return;
    }
    // The wallet returned a hash. Do not report success until the RPC shows it committed.
    for (let i = 1; i <= 40; i++) {
      setPhase({ p: "confirming", hash, tries: i });
      try {
        const r = await lookupTx(net, hash);
        if (r) {
          const err = r.tx_result.ResponseBase.Error;
          if (err) {
            setPhase({ p: "failed", hash, error: extractRealmError(r.tx_result.ResponseBase.Log || err.value) });
          } else {
            setPhase({ p: "done", hash, height: r.height });
            toast(`${tx.verb}.`, tx.next);
            tx.onConfirmed?.();
            refresh();
          }
          return;
        }
      } catch {
        /* RPC hiccup: keep polling */
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
    setPhase({
      p: "failed",
      hash,
      error: "The wallet broadcast this transaction, but it hasn't appeared on-chain yet. Check the hash on the network before retrying.",
    });
  }

  const technical = (
    <details className="tech" open={showCli}>
      <summary>Technical details</summary>
      <dl className="tech-rows">
        <div>
          <dt>Contract</dt>
          <dd className="mono">{tx.call.pkgPath}</dd>
        </div>
        <div>
          <dt>Function</dt>
          <dd className="mono">{tx.call.func}</dd>
        </div>
        <div>
          <dt>Arguments</dt>
          <dd>
            <ol className="args">
              {tx.call.args.map((v, i) => (
                <li key={i} className="mono">
                  {v === "" ? <span className="dim">(empty)</span> : v}
                </li>
              ))}
            </ol>
          </dd>
        </div>
        <div>
          <dt>Signer</dt>
          <dd className="mono">{address ?? "Not connected"}</dd>
        </div>
      </dl>
      <p className="dim small">The same call from the command line, for signing with gnokey instead of a browser wallet:</p>
      <pre>{gnokeyCommand(net, tx.call)}</pre>
      <CopyButton text={gnokeyCommand(net, tx.call)} label="Copy gnokey command" />
    </details>
  );

  return (
    <div className="sheet-backdrop" data-lenis-prevent onMouseDown={(e) => e.target === e.currentTarget && !busy && closeTx()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="tx-title" tabIndex={-1} ref={dialog}>
        <header className="sheet-top">
          <h2 id="tx-title">{tx.title}</h2>
          <button className="icon-btn" onClick={closeTx} disabled={busy} aria-label="Close">
            ×
          </button>
        </header>

        <div className={`tx-summary${tx.preview ? " has-preview" : ""}${phase.p === "done" ? " is-done" : ""}`}>
          {tx.preview && <div className="tx-preview">{tx.preview}</div>}
          <div>
            <p className="tx-sentence" key={phase.p === "done" ? "done" : "summary"}>
              {phase.p === "done" ? `${tx.verb}.` : tx.summary}
            </p>
            {tx.details.length > 0 && (
              <dl className="tx-facts">
                {tx.details.map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </div>

        <dl className="tx-meta">
          <div>
            <dt>Signing as</dt>
            <dd className="mono">{address ? shortAddr(address) : "Not connected"}</dd>
          </div>
          <div>
            <dt>Network</dt>
            <dd>{net.label}</dd>
          </div>
          <div>
            <dt>Fee</dt>
            <dd>Shown by your wallet before you approve. Testnet tokens only.</dd>
          </div>
        </dl>

        {phase.p !== "review" && (
          <ol className="tx-steps" aria-label="Progress">
            {STEPS.map((st, i) => (
              <li key={st} className={i < stepIndex ? "done" : i === stepIndex ? "now" : phase.p === "failed" && i === 2 ? "fail" : ""}>
                {st}
              </li>
            ))}
          </ol>
        )}

        {phase.p === "review" && phase.error && (
          <p className="notice warn" role="alert">
            {phase.error}
          </p>
        )}
        {phase.p === "review" && !hasWallet() && (
          <p className="notice">No browser wallet found. Install Adena, or use the gnokey command in the technical details.</p>
        )}
        {phase.p === "wallet" && <p className="notice">Approve or decline in your wallet. Nothing is sent until you approve.</p>}
        {phase.p === "confirming" && (
          <p className="notice" aria-live="polite">
            Sent. Waiting for the block that includes it.
            <Hash h={phase.hash} />
          </p>
        )}
        {phase.p === "done" && (
          <p className="notice ok" aria-live="polite">
            <svg className="ok-check" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="10.5" pathLength={1} />
              <path d="M7 12.4l3.2 3.2L17 8.8" pathLength={1} />
            </svg>
            Confirmed in block {phase.height}.<Hash h={phase.hash} />
          </p>
        )}
        {phase.p === "failed" && (
          <div className="notice bad" role="alert">
            <p>{phase.error}</p>
            <Hash h={phase.hash} />
          </div>
        )}

        <div className="sheet-actions">
          {phase.p === "done" ? (
            <>
              {tx.next && (
                <a className="btn" href={tx.next.href} onClick={closeTx}>
                  {tx.next.label}
                </a>
              )}
              <button className="btn primary" onClick={closeTx}>
                Done
              </button>
            </>
          ) : phase.p === "failed" ? (
            <>
              <button className="btn" onClick={closeTx}>
                Close
              </button>
              <button className="btn primary" onClick={() => setPhase({ p: "review" })}>
                Review again
              </button>
            </>
          ) : (
            <>
              <button className="btn ghost" onClick={closeTx} disabled={busy}>
                Cancel
              </button>
              <button className={`btn ${tx.danger ? "danger-solid" : "primary"}`} onClick={sign} disabled={busy || !address || !hasWallet()}>
                {phase.p === "wallet" ? "Waiting for wallet…" : phase.p === "confirming" ? "Confirming…" : "Sign with wallet"}
              </button>
            </>
          )}
        </div>

        {phase.p !== "done" && technical}
      </div>
    </div>
  );
}
