/*
  Motion system. One place decides whether the page moves at all, owns the smooth scroll,
  and wires the small declarative helpers the screens use:

    data-reveal="up" | "words" | "lines" | "stagger" | "letters"  plays once when it enters the viewport
    data-magnetic                                                  leans a little toward the pointer

  "lines" splits static text into masked lines (GSAP SplitText) that rise from under their own
  line box. Use it only on text React won't re-render: SplitText owns those child nodes.

  Everything degrades to a still, fully visible page under prefers-reduced-motion, and the
  html.motion class is the only switch the stylesheet uses for hidden-before-reveal states.
*/
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import Lenis from "lenis";

gsap.registerPlugin(ScrollTrigger, SplitText);

export { gsap, ScrollTrigger };

export const reducedMotion = (): boolean =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const finePointer = (): boolean =>
  typeof window !== "undefined" && window.matchMedia("(hover: hover) and (pointer: fine)").matches;

let lenis: Lenis | null = null;

/** Called once at startup. Returns false when motion is off, so nothing else is wired. */
export function initMotion(): boolean {
  const root = document.documentElement;
  if (reducedMotion()) {
    root.classList.remove("motion");
    return false;
  }
  root.classList.add("motion");

  // lerp-damped wheel scroll; touch stays native (syncTouch off), which is smoother on phones
  lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.95, touchMultiplier: 1.2 });
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((time) => lenis?.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);

  // data arrives after the first paint and changes the page height; keep triggers honest
  let t = 0;
  new ResizeObserver(() => {
    window.clearTimeout(t);
    t = window.setTimeout(() => ScrollTrigger.refresh(), 160);
  }).observe(document.body);

  startReveals();
  return true;
}

export function scrollToTop() {
  if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
  else window.scrollTo({ top: 0 });
}

/** Scrolls so the element's top sits `offset` px below the top of the window. */
export function scrollToElement(el: Element, offset = 120) {
  const top = el.getBoundingClientRect().top + window.scrollY - offset;
  if (lenis) lenis.scrollTo(Math.max(0, top), { duration: 1.1 });
  else window.scrollTo({ top: Math.max(0, top), behavior: reducedMotion() ? "auto" : "smooth" });
}

/** Freezes the page behind a modal. Inner scroll areas carry data-lenis-prevent. */
export function lockScroll(on: boolean) {
  if (!lenis) return;
  if (on) lenis.stop();
  else lenis.start();
}

/* ——— reveals ——— */

let io: IntersectionObserver | null = null;

/* text in masked lines: split as soon as it is in the DOM (so it is hidden before it is seen),
   played when it enters; autoSplit re-splits on resize and font load and keeps the progress */
const linePlayers = new WeakMap<HTMLElement, () => void>();
const splits = new Map<HTMLElement, SplitText>();

function splitLines(el: HTMLElement) {
  let shown = false;
  let tween: gsap.core.Tween | null = null;
  const split = SplitText.create(el, {
    type: "lines",
    mask: "lines",
    linesClass: "ln",
    tag: "span",
    aria: "none",
    autoSplit: true,
    onSplit: (self) => {
      el.classList.add("is-split");
      tween = gsap.fromTo(
        self.lines,
        { yPercent: 108 },
        { yPercent: 0, duration: 1.15, ease: "expo.out", stagger: 0.09, paused: !shown },
      );
      return tween;
    },
  });
  splits.set(el, split);
  const delay = Number(el.dataset.revealDelay) || 0;
  linePlayers.set(el, () => {
    shown = true;
    gsap.delayedCall(delay, () => tween?.play());
  });
}

function prepare(el: HTMLElement) {
  const kind = el.dataset.reveal;
  if (kind === "stagger") {
    Array.from(el.children).forEach((c, i) => (c as HTMLElement).style.setProperty("--i", String(Math.min(i, 14))));
  }
  if (kind === "words" || kind === "letters") {
    el.querySelectorAll<HTMLElement>(".wi, .li").forEach((c, i) => c.style.setProperty("--i", String(i)));
  }
}

function startReveals() {
  io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const el = e.target as HTMLElement;
        io?.unobserve(el);
        prepare(el);
        // after the preloader has lifted, and a frame late so the hidden state is painted first
        introDone.then(() =>
          requestAnimationFrame(() => {
            el.classList.add("is-in");
            linePlayers.get(el)?.();
          }),
        );
      }
    },
    { rootMargin: "0px 0px -8% 0px", threshold: 0.01 },
  );
  const scan = () => {
    // splits left behind by a screen that has gone
    splits.forEach((split, el) => {
      if (el.isConnected) return;
      split.revert();
      splits.delete(el);
    });
    document.querySelectorAll<HTMLElement>("[data-reveal]:not([data-reveal-seen])").forEach((el) => {
      el.dataset.revealSeen = "";
      if (el.dataset.reveal === "lines") splitLines(el);
      io?.observe(el);
    });
  };
  scan();
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      scan();
    });
  }).observe(document.body, { childList: true, subtree: true });
}

/* ——— intro gate: the hero waits for the preloader to lift ——— */

let introResolve: () => void = () => {};
export const introDone: Promise<void> = new Promise((r) => (introResolve = r));
export const finishIntro = () => introResolve();

/* ——— route transitions ——— */

type Swap = () => void;
type CurtainListener = (swap: Swap) => void;
let curtainListener: CurtainListener | null = null;
export const onCurtain = (fn: CurtainListener | null) => {
  curtainListener = fn;
};
let swapHooks: (() => void)[] = [];
/** Runs `fn` once, right before the next screen swaps in (under the curtain, when there is one). */
export function onNextSwap(fn: () => void) {
  swapHooks.push(fn);
}
export function runSwapHooks() {
  const hooks = swapHooks;
  swapHooks = [];
  hooks.forEach((h) => h());
}

/** Plays the page curtain if it is mounted and motion is on; otherwise swaps at once. */
export function transitionTo(swap: Swap) {
  if (curtainListener && document.documentElement.classList.contains("motion")) curtainListener(swap);
  else swap();
}
