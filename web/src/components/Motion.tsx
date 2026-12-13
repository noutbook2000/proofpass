import { Fragment, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { finePointer, finishIntro, gsap, onCurtain, reducedMotion } from "../lib/motion";
import { onSoundChange, play as sound, setSound, soundOn } from "../lib/sound";
import { Seal, type SealInputs } from "./Seal";

/** the brand mark (the same inputs as Logo in Seal.tsx) */
const LOGO: SealInputs = { kind: "proof.pass", issuer: "gno.land", record: 1, holder: "you" };

const motionOn = () => typeof document !== "undefined" && document.documentElement.classList.contains("motion");

/**
 * Words that rise out of their own line box. Real text stays in the DOM (the spaces are
 * text nodes), so headings read and search normally.
 */
export function Words({ text, from = 0 }: { text: string; from?: number }) {
  const words = text.split(" ");
  return (
    <>
      {words.map((w, i) => (
        <Fragment key={i}>
          <span className="w">
            <span className="wi" style={{ ["--i" as string]: from + i }}>
              {w}
            </span>
          </span>
          {i < words.length - 1 ? " " : ""}
        </Fragment>
      ))}
    </>
  );
}

/**
 * Button label that rolls letter by letter on hover. The visible letters are decorative;
 * the accessible name comes from the screen-reader copy, so it stays "Connect wallet".
 */
export function Roll({ text }: { text: string }) {
  const letters = [...text];
  const row = (cls: string) => (
    <span className={cls}>
      {letters.map((ch, i) => (
        <span key={i} style={{ ["--i" as string]: i }}>
          {ch === " " ? " " : ch}
        </span>
      ))}
    </span>
  );
  return (
    <>
      <span className="roll" aria-hidden="true">
        {row("roll-a")}
        {row("roll-b")}
      </span>
      <span className="sr-only">{text}</span>
    </>
  );
}

/** A figure that counts up the first time it is seen, and eases to new values after. */
export function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(() => (motionOn() ? 0 : value));
  const cur = useRef(shown);
  const seen = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || !motionOn()) {
      setShown(value);
      cur.current = value;
      return;
    }
    let raf = 0;
    const run = () => {
      const from = cur.current;
      const to = value;
      if (from === to) return;
      const t0 = performance.now();
      const dur = Math.min(1800, 700 + Math.abs(to - from) * 60);
      const tick = (t: number) => {
        const k = Math.min(1, (t - t0) / dur);
        const v = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 4)));
        cur.current = v;
        setShown(v);
        if (k < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    if (seen.current) {
      run();
      return () => cancelAnimationFrame(raf);
    }
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      seen.current = true;
      run();
    });
    io.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, [value]);
  return <span ref={ref}>{shown}</span>;
}

/**
 * Buttons marked data-magnetic lean a little toward the pointer and spring back when it leaves.
 * The system cursor stays as it is. Fine pointers only, and not under reduced motion.
 */
export function Magnetic() {
  useEffect(() => {
    if (!finePointer() || reducedMotion()) return;
    let magnet: HTMLElement | null = null;
    const release = (el: HTMLElement) => gsap.to(el, { x: 0, y: 0, duration: 0.9, ease: "elastic.out(1, 0.45)" });
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || !magnet) return;
      const r = magnet.getBoundingClientRect();
      gsap.to(magnet, {
        x: (e.clientX - (r.left + r.width / 2)) * 0.25,
        y: (e.clientY - (r.top + r.height / 2)) * 0.35,
        duration: 0.6,
        ease: "power3",
      });
    };
    const over = (e: PointerEvent) => {
      const t = e.target as Element | null;
      const m = (t?.closest?.("[data-magnetic]") as HTMLElement | null) ?? null;
      if (m === magnet) return;
      if (magnet) release(magnet);
      magnet = m;
    };
    const leave = () => {
      if (magnet) release(magnet);
      magnet = null;
    };
    window.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerover", over, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      window.removeEventListener("pointermove", move);
      document.removeEventListener("pointerover", over);
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, []);
  return null;
}

const INTRO_KEY = "proofpass.intro";

/**
 * First visit only: the ProofPass seal sweeps in ring by ring while a counter runs to 100,
 * then the paper lifts and the hero plays its own entrance. About two seconds.
 */
export function Preloader({ network }: { network: string }) {
  const [show] = useState(() => {
    if (!motionOn()) return false;
    try {
      return !window.sessionStorage.getItem(INTRO_KEY);
    } catch {
      return true;
    }
  });
  const [gone, setGone] = useState(!show);
  const root = useRef<HTMLDivElement>(null);
  const num = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    if (!show || !root.current) {
      finishIntro();
      return;
    }
    try {
      window.sessionStorage.setItem(INTRO_KEY, "1");
    } catch {
      /* storage unavailable: it just plays again next time */
    }
    const counter = { v: 0 };
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ onComplete: () => setGone(true) });
      tl.to(counter, {
        v: 100,
        duration: 1.5,
        ease: "power2.inOut",
        onUpdate: () => {
          if (num.current) num.current.textContent = String(Math.round(counter.v));
        },
      }, 0)
        .from(".pl-bar i", { scaleX: 0, transformOrigin: "0 50%", duration: 1.5, ease: "power2.inOut" }, 0)
        .from(".pl-seal", { rotate: -90, scale: 0.86, duration: 1.7, ease: "power3.out" }, 0)
        .from(".pl-foot > *", { yPercent: 120, duration: 0.6, ease: "power3.out", stagger: 0.06 }, 0.1)
        .to(".pl-seal", { scale: 1.6, opacity: 0, duration: 0.6, ease: "power3.in" }, 1.6)
        .to(".pl-foot", { opacity: 0, duration: 0.3 }, 1.6)
        .add(() => finishIntro(), 1.8)
        .to(root.current, { clipPath: "inset(0% 0% 100% 0%)", duration: 1, ease: "expo.inOut" }, 1.72);
    }, root);
    return () => {
      ctx.revert();
      finishIntro();
    };
  }, [show]);

  if (gone) return null;
  return (
    <div className="preloader" ref={root} aria-hidden="true">
      <div className="pl-seal">
        <Seal inputs={LOGO} size="100%" rim />
      </div>
      <div className="pl-foot">
        <span className="pl-num" ref={num}>
          0
        </span>
        <span className="pl-bar">
          <i />
        </span>
        <span className="pl-caption">
          Reading the registry <span className="mono">{network}</span>
        </span>
      </div>
    </div>
  );
}

/**
 * Ink: what a rubber stamp leaves on paper. The edges wobble a little (low-frequency
 * displacement) and the ink lies unevenly: broad pale patches where the pad was dry, with a
 * fine grain inside them. It works in seal units, so every size of seal gets the same texture.
 */
function InkDefs() {
  return (
    <svg className="ink-defs" aria-hidden="true" width="0" height="0" focusable="false">
      <filter id="pp-ink" x="-6%" y="-6%" width="112%" height="112%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.16" numOctaves="2" seed="3" result="wobble" />
        <feDisplacementMap in="SourceGraphic" in2="wobble" scale="1.6" xChannelSelector="R" yChannelSelector="G" result="inked" />
        <feTurbulence type="fractalNoise" baseFrequency="0.07 0.09" numOctaves="3" seed="21" result="patches" />
        <feTurbulence type="fractalNoise" baseFrequency="1.3" numOctaves="1" seed="5" result="grain" />
        <feComposite in="patches" in2="grain" operator="arithmetic" k2="0.75" k3="0.35" result="pad" />
        <feColorMatrix in="pad" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -9 6.2" result="dry" />
        <feComponentTransfer in="dry" result="cover">
          <feFuncA type="linear" slope="0.52" intercept="0.48" />
        </feComponentTransfer>
        <feComposite in="inked" in2="cover" operator="in" />
      </filter>
    </svg>
  );
}

export interface StampShow {
  inputs: SealInputs;
  line: string;
}

let stampHandler: ((s: StampShow) => void) | null = null;

/** Play the stamping moment over the page. No-op without motion. */
export function playStamp(s: StampShow) {
  if (!motionOn()) return;
  stampHandler?.(s);
}

/**
 * The stamping moment: the offer's outline lifts off the page, slams down, and the ink
 * floods in ring by ring from the centre; the page shudders, the ink spatters a little, and
 * "Stamped." rises underneath. About two and a half seconds; a click hurries it along.
 */
export function StampMoment() {
  const [show, setShow] = useState<StampShow | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const tlRef = useRef<gsap.core.Timeline | null>(null);

  useEffect(() => {
    stampHandler = (s) => setShow(s);
    return () => {
      stampHandler = null;
    };
  }, []);

  useLayoutEffect(() => {
    const el = root.current;
    if (!show || !el) return;
    const ctx = gsap.context(() => {
      const fig = el.querySelector<HTMLElement>(".sm-figure");
      const R = (fig?.offsetWidth ?? 400) / 2;
      const specks = gsap.utils.toArray<HTMLElement>(".sm-speck");
      const ang = specks.map((_, i) => (i / specks.length) * Math.PI * 2 + Math.random() * 0.5);
      const far = specks.map(() => 1.08 + Math.random() * 0.16);
      let landed: { x: number; y: number; s: number; node: HTMLElement | null } | null = null;
      const flight = () => {
        if (landed) return landed;
        const fr = (fig ?? el).getBoundingClientRect();
        // first visible of these, in this order (not document order: the logo comes first there)
        const node =
          ['.nav a[href="#/passport"]', ".menu-btn", ".wordmark"]
            .map((sel) => document.querySelector<HTMLElement>(sel))
            .find((n): n is HTMLElement => {
              const r = n?.getBoundingClientRect();
              return !!r && r.width > 0 && r.height > 0;
            }) ?? null;
        const tr = node?.getBoundingClientRect() ?? new DOMRect(fr.left + fr.width / 2, -60, 0, 0);
        landed = {
          x: tr.left + tr.width / 2 - (fr.left + fr.width / 2),
          y: tr.top + tr.height / 2 - (fr.top + fr.height / 2),
          s: 34 / Math.max(1, fr.width),
          node,
        };
        return landed;
      };
      const tl = gsap.timeline({ onComplete: () => setShow(null) });
      tlRef.current = tl;
      tl.fromTo(el, { opacity: 0 }, { opacity: 1, duration: 0.3, ease: "power2.out" }, 0)
        .fromTo(".sm-press", { scale: 1.3, yPercent: -2 }, { scale: 1.2, yPercent: -5, duration: 0.6, ease: "power2.out" }, 0)
        .fromTo(".sm-shadow", { opacity: 0, scale: 1.24 }, { opacity: 1, scale: 1.18, duration: 0.6, ease: "power2.out" }, 0)
        .to(".sm-press", { scale: 0.955, yPercent: 0, duration: 0.17, ease: "power4.in" }, 0.62)
        .to(".sm-shadow", { opacity: 0, scale: 0.96, duration: 0.17, ease: "power4.in" }, 0.62)
        .addLabel("hit", 0.79)
        .add(() => sound("stamp"), "hit")
        .set(".sm-wire", { opacity: 0 }, "hit")
        .set(".sm-ink", { opacity: 1 }, "hit")
        .fromTo(".sm-ink .seal-ring", { opacity: 0 }, { opacity: 1, duration: 0.2, ease: "power2.out", stagger: { each: 0.05, from: "end" } }, "hit")
        .fromTo(".sm-impact", { opacity: 0.7, scale: 0.92 }, { opacity: 0, scale: 1.45, duration: 0.95, ease: "power3.out", immediateRender: false }, "hit")
        .to(".sm-stage", { keyframes: { x: [7, -6, 4, -2, 0] }, duration: 0.32, ease: "none" }, "hit")
        .to(".sm-press", { scale: 1, duration: 0.8, ease: "elastic.out(1, 0.5)" }, "hit+=0.02")
        .fromTo(
          specks,
          { opacity: 0, scale: 0.3, x: (i) => Math.sin(ang[i]) * R * 0.97, y: (i) => -Math.cos(ang[i]) * R * 0.97 },
          { opacity: 0.9, scale: 1, x: (i) => Math.sin(ang[i]) * R * far[i], y: (i) => -Math.cos(ang[i]) * R * far[i], duration: 0.45, ease: "power3.out" },
          "hit",
        )
        .to(specks, { opacity: 0, duration: 0.7 }, "hit+=0.55")
        .fromTo(".sm-copy > *", { yPercent: 110, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.7, stagger: 0.08, ease: "power4.out" }, "hit+=0.12")
        // then the mark flies into the passport: to the Passport link in the bar, or to the menu
        // button on phones, which flashes blue as it lands. Measured when the flight starts.
        .to(".sm-copy > *", { yPercent: -60, opacity: 0, duration: 0.35, ease: "power2.in", stagger: 0.04 }, "hit+=1.5")
        .to(
          ".sm-figure",
          { x: () => flight().x, y: () => flight().y, scale: () => flight().s, rotation: -60, duration: 0.8, ease: "power3.inOut" },
          "hit+=1.6",
        )
        .to(el, { backgroundColor: "rgba(241, 239, 233, 0)", duration: 0.6, ease: "power2.inOut" }, "hit+=1.68")
        .to(".sm-figure", { opacity: 0, duration: 0.14, ease: "none" }, "hit+=2.3")
        .add(() => {
          const t = flight().node;
          if (!t) return;
          t.classList.remove("got-mark");
          void t.offsetWidth; // restart the flash if it is still running
          t.classList.add("got-mark");
          window.setTimeout(() => t.classList.remove("got-mark"), 1000);
        }, "hit+=2.34");
    }, el);
    return () => {
      tlRef.current = null;
      ctx.revert();
    };
  }, [show]);

  return (
    <>
      <InkDefs />
      {show && (
        <div className="stamp-moment" ref={root} aria-hidden="true" onClick={() => tlRef.current?.timeScale(3)}>
          <div className="sm-stage">
            <div className="sm-figure">
              <span className="sm-shadow" />
              <div className="sm-press">
                <Seal className="sm-wire" inputs={show.inputs} tone="valid" wire size="100%" draw={false} rim />
                <Seal className="sm-ink" inputs={show.inputs} tone="valid" size="100%" draw={false} rim />
              </div>
              <span className="sm-impact" />
              {Array.from({ length: 9 }, (_, i) => (
                <i key={i} className="sm-speck" style={{ ["--s" as string]: (0.55 + ((i * 37) % 10) / 20).toFixed(2) } as CSSProperties} />
              ))}
            </div>
            <div className="sm-copy">
              <p className="sm-word">Stamped.</p>
              <p className="sm-line mono">{show.line}</p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * Between pages a sheet of signature blue sweeps up with the logo turning on it; the route swaps
 * underneath while it is covered and the sheet carries on upward. About 0.9s, never blocks input.
 */
export function Curtain() {
  const el = useRef<HTMLDivElement>(null);
  const [n, setN] = useState(0);
  const busy = useRef(false);
  const pending = useRef<(() => void) | null>(null);
  const tlRef = useRef<gsap.core.Timeline | null>(null);

  useEffect(() => {
    onCurtain((swap) => {
      pending.current = swap;
      // a second click while the sheet is up only changes where it lands
      if (busy.current) return;
      busy.current = true;
      setN((x) => x + 1);
    });
    return () => {
      onCurtain(null);
      tlRef.current?.kill();
    };
  }, []);

  useLayoutEffect(() => {
    const node = el.current;
    if (!n || !node) return;
    const mark = node.querySelector(".curtain-mark");
    const tl = gsap.timeline({
      onComplete: () => {
        busy.current = false;
      },
    });
    tlRef.current = tl;
    tl.set(node, { visibility: "visible", clipPath: "inset(100% 0% 0% 0%)" }, 0)
      .to(node, { clipPath: "inset(0% 0% 0% 0%)", duration: 0.42, ease: "power4.inOut" }, 0)
      .add(() => sound("paper"), 0)
      .fromTo(mark, { scale: 0.7, rotate: -70, opacity: 0 }, { scale: 1, rotate: 0, opacity: 1, duration: 0.5, ease: "expo.out" }, 0.16)
      .add(() => {
        const s = pending.current;
        pending.current = null;
        s?.();
      }, 0.42)
      .to(mark, { scale: 0.86, rotate: 50, opacity: 0, duration: 0.34, ease: "power3.in" }, 0.5)
      .to(node, { clipPath: "inset(0% 0% 100% 0%)", duration: 0.46, ease: "power4.inOut" }, 0.5)
      .set(node, { visibility: "hidden" });
  }, [n]);

  return (
    <div className="curtain" ref={el} aria-hidden="true">
      <span className="curtain-mark">
        <Seal inputs={LOGO} size="100%" draw={false} />
      </span>
    </div>
  );
}

/**
 * Sound on or off (off by default). Four bars: flat when off, set at different heights when on.
 * They don't loop. Shown upright in the right margin on wide screens and in the phone menu.
 */
/**
 * Sound on or off. The icon is a sine wave: flat while off, running while on. In the corner dock
 * it is icon-only (the name and state are for screen readers); the phone menu shows the words.
 */
export function SoundToggle({ className = "", withLabel = false }: { className?: string; withLabel?: boolean }) {
  const [on, setOn] = useState(soundOn);
  useEffect(() => onSoundChange(setOn), []);
  return (
    <button
      type="button"
      className={`sound-toggle${on ? " is-on" : ""} ${className}`}
      aria-pressed={on}
      aria-label={withLabel ? undefined : "Sound"}
      title={on ? "Sound on" : "Sound off"}
      onClick={() => setSound(!on)}
    >
      <svg className="st-wave" viewBox="0 0 24 12" aria-hidden="true">
        <g className="st-run">
          <path d="M-24 6Q-21-2-18 6T-12 6T-6 6T0 6T6 6T12 6T18 6T24 6T30 6T36 6" />
        </g>
      </svg>
      {withLabel && (
        <span className="st-label">
          Sound<span aria-hidden="true"> {on ? "on" : "off"}</span>
        </span>
      )}
    </button>
  );
}
