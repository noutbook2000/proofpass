/*
  The seal: the one visual of ProofPass.

  Every credential draws its own mark from the record itself. Four rings, each one read
  from a different field, so the picture works like a checksum anyone can redraw:

    ring 1 (outer)  credential kind      "hackathon.builder"
    ring 2          issuer address       g1…
    ring 3          record number        7
    ring 4 (inner)  holder address       g1…

  Each ring is a run of cells switched on or off by a seeded generator. Every ring starts
  from the same gap at twelve o'clock, so a seal always has an "up". Nothing here is stored
  on-chain; the seal is a pure function of public fields.
*/
import { useMemo, useState, type CSSProperties, type PointerEvent as RPointerEvent } from "react";
import type { Attestation } from "../lib/api";
import { displayState, hash32, mulberry, shortAddr, type Tone } from "../lib/format";

export type SealTone = Tone | "ink";

interface RingDef {
  r0: number;
  r1: number;
  n: number;
  seg: boolean; // segmented cells (dial-like) or merged arcs
}

const RINGS: RingDef[] = [
  { r0: 79, r1: 91, n: 72, seg: false },
  { r0: 64, r1: 73, n: 60, seg: true },
  { r0: 47, r1: 58, n: 48, seg: false },
  { r0: 33, r1: 41, n: 36, seg: true },
];

const TAU = Math.PI * 2;
const f = (n: number) => n.toFixed(2);

function point(r: number, a: number): [number, number] {
  return [r * Math.sin(a), -r * Math.cos(a)];
}

/** An annular sector from angle a0 to a1 (radians, 0 at twelve o'clock, clockwise). */
function sector(r0: number, r1: number, a0: number, a1: number): string {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const [x0, y0] = point(r1, a0);
  const [x1, y1] = point(r1, a1);
  const [x2, y2] = point(r0, a1);
  const [x3, y3] = point(r0, a0);
  return `M${f(x0)} ${f(y0)}A${r1} ${r1} 0 ${large} 1 ${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}A${r0} ${r0} 0 ${large} 0 ${f(x3)} ${f(y3)}Z`;
}

export interface Arc {
  d: string;
  t: number; // where it starts around the ring, 0..1, used to sweep the reveal
}

/** The bands the four rings occupy, in seal units, for drawing guides around them. */
export const RING_BANDS = RINGS.map(({ r0, r1, n }) => ({ r0, r1, n }));

/** The seed of one ring: the field hashed together with the ring's number. */
export const ringSeed = (input: string, ring: number) => hash32(`${ring}:${input}`);

/** Which cells of one ring are on, clockwise from twelve o'clock: the ring unrolled. */
export function ringCells(input: string, ring: number): boolean[] {
  const def = RINGS[ring];
  const rnd = mulberry(ringSeed(input, ring));
  const density = 0.42 + rnd() * 0.28;
  const on = Array.from({ length: def.n }, () => rnd() < density);
  on[0] = false;
  on[def.n - 1] = false;
  return on;
}

/** The cells of one ring for a given input. Pure: the same input always gives the same ring. */
export function ringArcs(input: string, ring: number): Arc[] {
  const def = RINGS[ring];
  const on = ringCells(input, ring);
  const step = TAU / def.n;
  const arcs: Arc[] = [];
  if (def.seg) {
    const gap = step * 0.2;
    on.forEach((v, i) => {
      if (v) arcs.push({ d: sector(def.r0, def.r1, i * step + gap / 2, (i + 1) * step - gap / 2), t: i / def.n });
    });
    return arcs;
  }
  let i = 0;
  while (i < def.n) {
    if (!on[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < def.n && on[j]) j++;
    arcs.push({ d: sector(def.r0, def.r1, i * step + step * 0.06, j * step - step * 0.06), t: i / def.n });
    i = j;
  }
  return arcs;
}

/** The fixed scale around every seal: a hairline with a tick every six degrees. */
const SCALE = (() => {
  let d = "";
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * TAU;
    const long = i % 5 === 0;
    const [x0, y0] = point(96, a);
    const [x1, y1] = point(long ? 100 : 98, a);
    d += `M${f(x0)} ${f(y0)}L${f(x1)} ${f(y1)}`;
  }
  return d;
})();

/*
  The rim: on large seals the scale gives way to two engraved lines, like the edge of a coin.
  No lettering: the record's fields are on the page beside the seal.
*/

export interface SealInputs {
  kind: string;
  issuer: string;
  record: string | number;
  holder: string;
}

/**
 * A seal. `style`: "solid" is an inked mark, "wire" an outline (an offer not yet accepted,
 * or one that was closed). `draw` sweeps the cells in, ring by ring, when it mounts.
 */
export function Seal({
  inputs,
  tone = "valid",
  wire = false,
  size = 160,
  draw = true,
  title,
  className = "",
  spin = false,
  rim = false,
}: {
  inputs: SealInputs;
  tone?: SealTone;
  wire?: boolean;
  size?: number | string;
  draw?: boolean;
  title?: string;
  className?: string;
  spin?: boolean;
  /** two engraved lines round the edge instead of the scale (large seals only) */
  rim?: boolean;
}) {
  const seeds = [inputs.kind, inputs.issuer, String(inputs.record), inputs.holder];
  const rings = useMemo(() => seeds.map((s, i) => ringArcs(s, i)), seeds); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <svg
      className={`seal tone-${tone}${wire ? " is-wire" : ""}${draw ? " is-drawn" : ""}${spin ? " is-spin" : ""} ${className}`}
      viewBox="-102 -102 204 204"
      width={size}
      height={size}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {rim ? (
        <g className="seal-rim">
          <circle className="seal-rim-line" r="92.8" pathLength={1} transform="rotate(-90)" />
          <circle className="seal-rim-line" r="100.6" pathLength={1} transform="rotate(-90)" />
        </g>
      ) : (
        <>
          <circle className="seal-hair" r="96" />
          <path className="seal-scale" d={SCALE} />
        </>
      )}
      <path className="seal-index" d="M0 -89.5 L-3.2 -95.5 L3.2 -95.5 Z" />
      {rings.map((arcs, ri) => (
        <g key={`${ri}:${seeds[ri]}`} className={`seal-ring r${ri}`} style={{ ["--ring" as string]: ri } as CSSProperties}>
          {arcs.map((a, i) => (
            <path key={i} className="seal-arc" d={a.d} style={{ ["--t" as string]: a.t.toFixed(3) } as CSSProperties} />
          ))}
        </g>
      ))}
      <circle className="seal-core-ring" r="26" />
      {/* no letters in the centre: the core ring and a dot */}
      <circle className="seal-dot" r="5" />
      {tone === "revoked" && (
        <g className="seal-cut">
          <path d="M-74 74 L74 -74" className="seal-cut-halo" />
          <path d="M-74 74 L74 -74" className="seal-cut-line" pathLength={1} />
        </g>
      )}
    </svg>
  );
}

export const inputsOf = (a: Attestation): SealInputs => ({ kind: a.kind, issuer: a.issuer, record: a.id, holder: a.subject });

/** Which ring a radius (in seal units, centre = 0) falls on; the bands meet halfway between rings. */
export function ringAt(r: number): number | null {
  if (r > 92.5 || r < 28) return null; // beyond ring 0 is the scale or the rim
  if (r >= 76) return 0;
  if (r >= 60.5) return 1;
  if (r >= 44.5) return 2;
  return 3;
}

/**
 * Reading a seal one ring at a time. Put `handlers` on a container that holds one seal and
 * `data-ring={ring}` on it (the stylesheet fades the other rings); spread `item(i)` on labels
 * that name a ring. The pointer over the seal picks the ring under it, whatever the seal's
 * rotation, because the point is mapped back into the seal's own coordinates.
 */
export function useRingFocus() {
  const [ring, setRing] = useState<number | null>(null);
  const handlers = {
    onPointerMove: (e: RPointerEvent<HTMLElement>) => {
      if (e.pointerType !== "mouse" || (e.target as Element).closest("[data-ring-item]")) return;
      const svg = e.currentTarget.querySelector<SVGSVGElement>("svg.seal");
      const m = svg?.getScreenCTM();
      if (!m) return;
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
      setRing(ringAt(Math.hypot(p.x, p.y)));
    },
    onPointerLeave: () => setRing(null),
  };
  const item = (i: number) => ({
    "data-ring-item": "",
    onPointerEnter: () => setRing(i),
    onPointerLeave: () => setRing(null),
  });
  return { ring, setRing, handlers, item };
}

/** The seal of a record, toned by its current state. Offers and closed records are outlines. */
export function SealFor({ a, size, draw, ghost, rim }: { a: Attestation; size?: number; draw?: boolean; ghost?: boolean; rim?: boolean }) {
  const s = displayState(a);
  const wire = ghost ?? (s.tone === "pending" || s.tone === "ended");
  return <Seal inputs={inputsOf(a)} tone={s.tone} wire={wire} size={size} draw={draw} rim={rim} title={`${a.title}: ${s.label}`} />;
}

/** A holder's or issuer's own mark, drawn in ink from their address alone. */
/** The inputs of a person's or issuer's mark: everything but the kind comes from the address. */
export function identityInputs(address: string, name?: string): SealInputs {
  return { kind: name ?? "id", issuer: address, record: address.slice(-6), holder: address.slice(2, 14) };
}

export function IdentitySeal({
  address,
  size = 120,
  initial,
  draw = true,
  rim = false,
}: {
  address: string;
  size?: number;
  initial?: string;
  draw?: boolean;
  /** two engraved lines round the edge (large marks only) */
  rim?: boolean;
}) {
  return (
    <span className="identity" style={{ width: size, height: size, ["--s" as string]: `${size}px` } as CSSProperties}>
      <Seal
        inputs={identityInputs(address, initial)}
        tone="ink"
        size={size}
        draw={draw}
        rim={rim}
      />
      <span className="sr-only">Mark of {shortAddr(address)}</span>
    </span>
  );
}

/** The ProofPass logo: the seal of its own name. */
export function Logo({ size = 28, draw = false }: { size?: number; draw?: boolean }) {
  return (
    <Seal inputs={{ kind: "proof.pass", issuer: "gno.land", record: 1, holder: "you" }} tone="valid" size={size} draw={draw} className="logo-seal" />
  );
}
