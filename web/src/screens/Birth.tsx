/*
  How a mark is drawn: a pinned scroll scene on the landing. Each of the four fields is
  typed in, and as it settles its ring sweeps round the seal, outer to inner. Then the rim is
  engraved and the finished mark is stamped. The rings are the real ones (ringSeed/ringCells
  inside Seal), so the scene builds exactly the mark the specimen shows.
  Kept sparse on purpose: four short lines on the left, the seal on the right, nothing else.
  Without motion the section is simply the finished state.
*/
import { useLayoutEffect, useRef } from "react";
import { RING_BANDS, Seal, type SealInputs } from "../components/Seal";
import { ScrollTrigger, gsap } from "../lib/motion";
import { play } from "../lib/sound";

const motionOn = () => document.documentElement.classList.contains("motion");
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

// where each stage sits on the scene's progress, 0..1
const RING_AT = [0.06, 0.25, 0.44, 0.63];
const RING_LEN = 0.19;
const RIM_AT = 0.82;
const STAMP_AT = 0.92;


export function Birth({ inputs }: { inputs: SealInputs }) {
  const root = useRef<HTMLElement>(null);
  const fields = [
    { k: "Kind", v: inputs.kind, show: inputs.kind },
    { k: "Issuer", v: inputs.issuer, show: inputs.issuer },
    { k: "Record", v: String(inputs.record), show: `No. ${String(inputs.record).padStart(4, "0")}` },
    { k: "Holder", v: inputs.holder, show: inputs.holder },
  ];

  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !motionOn()) return;
    const rows = [...el.querySelectorAll<HTMLElement>(".bf")];
    const typed = rows.map((r) => r.querySelector<HTMLElement>(".bf-typed"));
    const rings = [0, 1, 2, 3].map((i) => el.querySelector<SVGGElement>(`.birth-seal .seal-ring.r${i}`));
    const fig = el.querySelector<HTMLElement>(".birth-figure");
    let stage = -1;
    // a dry tick as each ring is set, a thump when the seal is stamped (only when sound is on)
    const done = rows.map(() => false);
    let stamped = false;
    let primed = false; // the first render only records where the scene already is

    const render = (p: number) => {
      rows.forEach((row, i) => {
        const q = clamp01((p - RING_AT[i]) / RING_LEN);
        const typing = clamp01(q / 0.35);
        const sweep = clamp01((q - 0.35) / 0.65);
        const full = fields[i].show;
        const t = typed[i];
        const text = full.slice(0, Math.round(full.length * typing));
        if (t && t.textContent !== text) t.textContent = text;
        rings[i]?.style.setProperty("--sweep", sweep.toFixed(3));
        row.classList.toggle("is-next", q <= 0);
        row.classList.toggle("is-active", q > 0 && q < 1);
        row.classList.toggle("is-typing", q > 0 && typing < 1);
        row.classList.toggle("is-done", q >= 1);
        if (q >= 1 !== done[i]) {
          done[i] = q >= 1;
          if (primed && done[i]) play("tick");
        }
      });
      const rim = clamp01((p - RIM_AT) / (STAMP_AT - RIM_AT - 0.02));
      fig?.style.setProperty("--rim", rim.toFixed(3));
      fig?.style.setProperty("--lift", clamp01((p - RIM_AT) / (STAMP_AT - RIM_AT)).toFixed(3));
      el.classList.toggle("is-stamped", p >= STAMP_AT);
      if (p >= STAMP_AT !== stamped) {
        stamped = p >= STAMP_AT;
        if (primed && stamped) play("stamp", 0.7);
      }
      primed = true;
      const next = p >= STAMP_AT ? 6 : p >= RIM_AT ? 5 : p < RING_AT[0] ? 0 : 1 + RING_AT.filter((a) => p >= a).length - 1;
      if (next !== stage) {
        stage = next;
        el.dataset.stage = String(stage);
      }
    };

    const proxy = { p: 0 };
    render(0);
    const to = gsap.quickTo(proxy, "p", { duration: 0.45, ease: "power3", onUpdate: () => render(proxy.p) });
    const st = ScrollTrigger.create({
      trigger: el,
      start: "top top",
      end: "bottom bottom",
      onUpdate: (s) => to(s.progress),
      onRefresh: (s) => to(s.progress),
    });
    return () => {
      st.kill();
      gsap.killTweensOf(proxy);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section className="birth" aria-labelledby="birth-h" ref={root} data-stage="6">
      <div className="birth-pin">
        <header className="birth-head">
          <h2 id="birth-h" data-reveal="lines">
            The mark is drawn <span className="birth-h2">by the record itself.</span>
          </h2>
          <p className="birth-lede" data-reveal="lines">
            Each field is hashed into a seed, and the seed switches the cells of one ring on or off. Nobody draws it, so anyone can redraw it from the
            chain.
          </p>
        </header>

        <ol className="birth-fields">
          {fields.map((f) => (
            <li key={f.k} className="bf is-done">
              <span className="bf-k">{f.k}</span>
              <span className="bf-v mono">
                <span className="bf-typed" aria-hidden="true">
                  {f.show}
                </span>
                <span className="sr-only">{f.show}</span>
              </span>
            </li>
          ))}
        </ol>

        <figure className="birth-figure" aria-hidden="true">
          <span className="birth-shadow" />
          <svg className="birth-guides" viewBox="-102 -102 204 204">
            {RING_BANDS.map((b, i) => (
              <g key={i}>
                <circle r={b.r0} />
                <circle r={b.r1} />
              </g>
            ))}
            <path d="M-101 0H-94M94 0H101M0 101V94" />
          </svg>
          <div className="birth-seal">
            <Seal inputs={inputs} tone="valid" size="100%" draw={false} rim />
          </div>
          <span className="birth-impact" />
        </figure>

      </div>
    </section>
  );
}
