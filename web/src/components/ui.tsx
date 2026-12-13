import { useState, type ReactNode } from "react";
import type { Attestation } from "../lib/api";
import { displayState, fmtDate, shortAddr } from "../lib/format";
export { SealFor } from "./Seal";
import { Seal, type SealInputs } from "./Seal";
import { REALM } from "../lib/config";
import { useApp } from "../state";
import { Words } from "./Motion";

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className="btn small"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        } catch {
          window.prompt("Copy this:", text);
        }
      }}
    >
      {done ? "Copied" : label}
    </button>
  );
}

/** An address you can copy with one click. Shows the short form unless `full`. */
export function Addr({ a, full = false, plain = false }: { a: string; full?: boolean; plain?: boolean }) {
  const [done, setDone] = useState(false);
  if (plain)
    return (
      <span className="mono addr" title={a}>
        {full ? a : shortAddr(a)}
      </span>
    );
  return (
    <button
      type="button"
      className={`mono addr copyable${done ? " copied" : ""}`}
      title={done ? "Copied" : `Copy ${a}`}
      aria-label={done ? "Address copied" : `Copy address ${a}`}
      onClick={async (e) => {
        e.preventDefault();
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(a);
          setDone(true);
          setTimeout(() => setDone(false), 1400);
        } catch {
          /* clipboard refused */
        }
      }}
    >
      {done ? "Copied" : full ? a : shortAddr(a)}
    </button>
  );
}

/** Status as a word in its tone, led by a small filled or hollow disc. */
export function StatusPill({ a }: { a: Attestation }) {
  const s = displayState(a);
  return <span className={`status tone-${s.tone}`}>{s.label}</span>;
}

/** When a record last changed, for list rows. */
export const lastDate = (a: Attestation) => fmtDate(a.revokedAt || a.closedAt || a.acceptedAt || a.offeredAt);

export function Empty({ title, children, art }: { title: string; children?: ReactNode; art?: ReactNode }) {
  return (
    <div className={`empty${art ? " has-art" : ""}`}>
      {art && <div className="empty-art">{art}</div>}
      <div>
        <p className="empty-title">{title}</p>
        {children && <div className="empty-body">{children}</div>}
      </div>
    </div>
  );
}

/**
 * The place a mark will go, for empty states: crop marks and a dashed circle, like the box on a
 * form that says "affix stamp here", with the future mark drawn in faint outline inside it.
 */
export function EmptyMark({ inputs, caption }: { inputs: SealInputs; caption?: string }) {
  return (
    <figure className="empty-mark" aria-hidden="true">
      <div className="em-box" data-reveal="seal">
        <span className="em-place" />
        <div className="em-seal">
          <Seal inputs={inputs} tone="ended" wire size="100%" />
        </div>
      </div>
      {caption && <figcaption className="em-caption mono">{caption}</figcaption>}
    </figure>
  );
}

/** Placeholder shapes in the layout of what is loading, so nothing jumps when data arrives. */
export function Skeleton({ kind, rows = 3 }: { kind: "book" | "rows" | "lines"; rows?: number }) {
  if (kind === "book")
    return (
      <div className="sk-dossier" role="status" aria-label="Loading passport">
        <span className="sk-disc" />
        <span className="sk-line" style={{ width: "48%" }} />
        <span className="sk-line" style={{ width: "30%" }} />
      </div>
    );
  return (
    <div className={`sk-${kind}`} role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="sk-row">
          <span className="sk-dot" />
          <span className="sk-line" style={{ width: `${62 - i * 9}%` }} />
        </div>
      ))}
    </div>
  );
}

export function Loading({ label = "Reading from chain" }: { label?: string }) {
  return (
    <p className="loading" role="status">
      <span className="dot" />
      {label}
    </p>
  );
}

export function ErrorNote({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="notice bad" role="alert">
      <p>{message}</p>
      {retry && (
        <button className="btn small" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}

/** Page header: a mono index line, the title rising word by word, a lede and an optional action. */
export function PageHead({ title, index, seed, children, aside }: { title: string; index?: string; seed?: string; children?: ReactNode; aside?: ReactNode }) {
  const { address } = useApp();
  // every page carries its own mark as a watermark: the page is the kind, its number the record.
  // The index is not shown; it only seeds that mark.
  const [no, name] = (index ?? title).split("/").map((s) => s.trim());
  const kind = seed ?? (name ?? title).toLowerCase().replace(/\s+/g, ".");
  return (
    <header className="phead">
      <div className="phead-mark" aria-hidden="true">
        <Seal inputs={{ kind, issuer: REALM, record: Number(no) || 0, holder: address ?? "anyone" }} tone="valid" wire size="100%" draw={false} rim />
      </div>
      <h1 className="phead-title" data-reveal="words">
        <Words text={title} />
      </h1>
      {(children || aside) && (
        <div className="phead-row">
          {children && (
            <div className="phead-lede">
              {children}
            </div>
          )}
          {aside && <div className="phead-aside">{aside}</div>}
        </div>
      )}
    </header>
  );
}

/** Gate for screens that need a connected wallet. */
export function NeedsWallet({ children, why }: { children: ReactNode; why: string }) {
  const { address, connect, connecting, connectError } = useApp();
  if (address) return <>{children}</>;
  return (
    <div className="gate">
      <p className="gate-why">{why}</p>
      <button className="btn primary" onClick={connect} disabled={connecting}>
        {connecting ? "Connecting…" : "Connect wallet"}
      </button>
      {connectError && (
        <p className="notice warn" role="alert">
          {connectError}
        </p>
      )}
    </div>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
  count,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: ReactNode;
  count?: [number, number];
}) {
  return (
    <label className={`field${error ? " has-error" : ""}`}>
      <span className="field-label">
        {label}
        {count && (
          <span className={`count${count[0] > count[1] ? " over" : ""}`}>
            {count[0]}/{count[1]}
          </span>
        )}
      </span>
      {children}
      {error ? <span className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}

export const runeLen = (s: string) => [...s.trim()].length;
const CONTROL_RE = new RegExp("[" + String.fromCharCode(0) + "-" + String.fromCharCode(0x1f) + String.fromCharCode(0x7f) + "-" + String.fromCharCode(0x9f) + String.fromCharCode(0x2028) + String.fromCharCode(0x2029) + "]");
export const hasControl = (s: string) => CONTROL_RE.test(s);
