/*
  The one-minute tour of the sandbox. It walks the real screens, in the real roles: Ada makes a
  passport, Gnome Tavern Hackathon offers her a mark, she stamps it, a check reads it as valid,
  the issuer revokes it, the same check now says no. The tour switches the role and the page,
  fills the forms in and rings the thing to press; the person still presses and signs, so they
  see every sheet a real user sees. A step is done when the sandbox says so (or, for a check,
  when Verify reports its answer); then "Next" moves on, so no animation is cut short.
  Sandbox builds only.
*/
import { useEffect, useRef, useState } from "react";
import { ROLES, SANDBOX, currentRole, onSandboxChange, resetSandbox, setRole, tourFacts, type Role } from "../lib/sandbox";
import { introDone, onNextSwap, scrollToElement } from "../lib/motion";
import { onTourSignal, setDraft, setTour, tourSeen, useTourState } from "../lib/tour";
import { useApp } from "../state";

const H = ROLES.holder.address;
const I = ROLES.issuer.address;
const KIND = "hackathon.builder";
const VERIFY = `#/verify?subject=${H}&kind=${KIND}&issuer=${I}`;

interface Facts {
  passport: boolean;
  id: number;
  status: string | null;
  verdict: boolean | null;
}

interface Step {
  role: Role;
  href: string;
  title: string;
  text: string;
  doneText: string;
  /** the realm call this step makes */
  call: string;
  target: (f: Facts) => Element | null;
  done: (f: Facts) => boolean;
  draft?: [string, Record<string, string>];
}

const q = (s: string) => document.querySelector(s);
/** the button inside `scope` whose text matches: the ring goes round the one thing to press */
const button = (scope: Element | null | undefined, text: RegExp) =>
  (scope && [...scope.querySelectorAll("button")].find((b) => text.test(b.textContent ?? ""))) || null;

const STEPS: Step[] = [
  {
    role: "holder",
    href: "#/passport",
    title: "Make a passport",
    text: "You are Ada, a holder. Her name is filled in: press Create passport, then sign in the wallet sheet.",
    doneText: "Ada has a passport. It stays empty until someone sends her a mark.",
    call: "CreateProfile(name, bio)",
    target: () => button(q(".create-copy form"), /Create passport/),
    done: (f) => f.passport,
    draft: ["profile", { name: "Ada Builder", bio: "Building small things on Gno.land." }],
  },
  {
    role: "issuer",
    href: "#/issuer",
    title: "Send Ada a mark",
    text: "Now you are Gnome Tavern Hackathon, an issuer the registry admitted. The offer to Ada is filled in: press Send offer and sign.",
    doneText: "Sent. It waits in Ada's inbox as an outline: nothing reaches her passport until she agrees.",
    call: `OfferAttestation(ada, "${KIND}", …)`,
    target: () => button(q(".issuer-grid form"), /Send offer/),
    done: (f) => f.id > 0,
    draft: [
      "offer",
      { subject: H, kind: KIND, title: "Hackathon Builder", desc: "Took the ProofPass tour from start to finish." },
    ],
  },
  {
    role: "holder",
    href: "#/inbox",
    title: "Stamp it",
    text: "Back to Ada. The offer is in her inbox: press Stamp into passport and sign.",
    doneText: "Stamped with Ada's own signature. Now it counts.",
    call: "AcceptAttestation(id)",
    target: () => button(q(".offers .offer"), /Stamp into passport/),
    done: (f) => f.status === "Active" || f.status === "Revoked",
  },
  {
    role: "holder",
    href: VERIFY,
    title: "Check it like a contract would",
    text: "This is the read any realm can make in one call. The holder, the kind and the trusted issuer are filled in, and the check runs by itself.",
    doneText: "Valid: an admitted issuer sent it, Ada accepted it, nobody revoked it.",
    call: `CheckCredential(ada, issuer, "${KIND}")`,
    target: () => q(".verdict-panel"),
    done: (f) => f.verdict === true || f.status === "Revoked",
  },
  {
    role: "issuer",
    href: "#/issuer",
    title: "Revoke it",
    text: "The issuer again. Find Hackathon Builder under Issued by you, press Revoke and confirm.",
    doneText: "Revoked. It stays on Ada's passport, cut through, so the history is honest.",
    call: "RevokeAttestation(id)",
    target: (f) => button(q(`.rows a[href="#/a/${f.id}"]`)?.closest(".row"), /Revoke/),
    done: (f) => f.status === "Revoked",
  },
  {
    role: "holder",
    href: VERIFY,
    title: "Check again",
    text: "The same read, a block later.",
    doneText: "Not valid any more, with the reason. Every gate that asks now gets the same answer.",
    call: `CheckCredential(ada, issuer, "${KIND}")`,
    target: () => q(".verdict-panel"),
    done: (f) => f.verdict === false,
  },
];

const RING_PAD = 8;

export function Tour() {
  const t = useTourState();
  const { refresh } = useApp();
  const [facts, setFacts] = useState<Facts>(() => ({ ...tourFacts(H, I, KIND), verdict: null }));
  const ring = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  const step = t.phase === "on" ? STEPS[t.step] : null;
  const done = !!step && step.done(facts);

  // keep the facts current: every sandbox change, and the answer of every check
  useEffect(() => {
    if (!SANDBOX) return;
    const read = () => setFacts((f) => ({ ...f, ...tourFacts(H, I, KIND) }));
    const off1 = onSandboxChange(read);
    const off2 = onTourSignal((name, data) => {
      if (name === "verified") setFacts((f) => ({ ...f, verdict: !!data }));
    });
    return () => {
      off1();
      off2();
    };
  }, []);

  // invite once, on the start page, after the preloader has gone
  useEffect(() => {
    if (!SANDBOX || t.phase !== "off" || tourSeen.get()) return;
    let live = true;
    introDone.then(() =>
      window.setTimeout(() => {
        if (live && (window.location.hash === "" || window.location.hash === "#/")) setTour({ phase: "invite" });
      }, 1400),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the sound dock sits where the card goes
  useEffect(() => {
    document.documentElement.classList.toggle("has-tour", t.phase !== "off");
  }, [t.phase]);

  // the card's height, so toasts on narrow screens stack above it instead of over its buttons
  useEffect(() => {
    const el = card.current;
    const root = document.documentElement;
    if (!el) return;
    const ro = new ResizeObserver(() => root.style.setProperty("--tour-h", `${Math.round(el.offsetHeight)}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty("--tour-h");
    };
  }, [t.phase]);

  // entering a step: the right role, its draft, its page, then bring its target into view
  useEffect(() => {
    if (!step) return;
    setFacts((f) => ({ ...f, verdict: null }));
    go(step);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.phase, t.step]);

  // the ring follows its target every frame while the step is open
  useEffect(() => {
    const el = ring.current;
    if (!el || !step || done) {
      if (el) el.style.opacity = "0";
      return;
    }
    let raf = 0;
    const tick = () => {
      const target = step.target(facts);
      const r = target?.getBoundingClientRect();
      if (r && r.width > 0) {
        const radius = parseFloat(getComputedStyle(target as Element).borderTopLeftRadius) || 0;
        el.style.opacity = "1";
        el.style.left = `${r.left - RING_PAD}px`;
        el.style.top = `${r.top - RING_PAD}px`;
        el.style.width = `${r.width + RING_PAD * 2}px`;
        el.style.height = `${r.height + RING_PAD * 2}px`;
        el.style.borderRadius = `${radius + RING_PAD}px`;
      } else {
        el.style.opacity = "0";
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [step, done, facts]);

  function go(s: Step) {
    const swapRole = currentRole() !== s.role;
    if (s.draft) setDraft(...s.draft);
    if (window.location.hash !== s.href) {
      // the new role takes over under the curtain, so the old screen never redraws for it
      if (swapRole) onNextSwap(() => setRole(s.role));
      window.location.hash = s.href;
    } else if (swapRole) setRole(s.role);
    // wait for the screen (and its data) to arrive; if the target isn't already in plain view,
    // scroll just far enough to bring it into the free space between the top bar and the card,
    // so what leads up to it (the filled-in form) stays in sight; a tall target aligns its top
    const started = Date.now();
    const find = () => {
      const el = s.target({ ...tourFacts(H, I, KIND), verdict: null });
      if (!el) {
        if (Date.now() - started < 6000) window.setTimeout(find, 150);
        return;
      }
      const r = el.getBoundingClientRect();
      const z = freeZone(r);
      if (r.top >= z.top && r.bottom <= z.bottom) return;
      const fits = r.height <= z.bottom - z.top;
      scrollToElement(el, !fits || r.top < z.top ? z.top : z.bottom - r.height);
    };
    window.setTimeout(find, 450);
  }

  /** the part of the screen nothing covers: below the top bar, and above the card where the
      target shares its columns (on a phone, always; on a wide screen, only on the right) */
  function freeZone(r: DOMRect) {
    const bar = (document.querySelector(".topbar") as HTMLElement | null)?.offsetHeight ?? 72;
    const c = card.current?.getBoundingClientRect();
    const under = !!c && r.right > c.left - 12 && r.left < c.right + 12;
    return { top: bar + 28, bottom: (under && c ? c.top : window.innerHeight) - 28 };
  }

  function start() {
    tourSeen.set();
    resetSandbox();
    setRole("holder");
    refresh();
    setTour({ phase: "on", step: 0 });
  }

  function next() {
    if (t.step < STEPS.length - 1) setTour({ step: t.step + 1 });
    else setTour({ phase: "end" });
  }

  function close() {
    tourSeen.set();
    setTour({ phase: "off", step: 0 });
  }

  if (!SANDBOX || t.phase === "off") return null;

  return (
    <>
      <div className="tour-ring" ref={ring} aria-hidden="true" />
      <aside className={`tour tour-${t.phase}${done ? " is-done" : ""}`} aria-label="Tour" ref={card}>
        {t.phase !== "invite" && (
          <div className="tour-bar" aria-hidden="true">
            {STEPS.map((_, i) => (
              <i key={i} className={t.phase === "end" || i < t.step || (i === t.step && done) ? "is-done" : i === t.step ? "is-now" : ""} />
            ))}
          </div>
        )}
        <button className="icon-btn tour-x" onClick={close} aria-label="Close the tour">
          ×
        </button>

        {t.phase === "invite" && (
          <>
            <h2 className="tour-title">See it work in a minute</h2>
            <p className="tour-text">
              Play the holder, the issuer and the verifier in turn: make a passport, receive a mark, stamp it, check it, revoke it. It starts from a
              clean sandbox.
            </p>
            <div className="tour-actions">
              <button className="btn primary small" onClick={start}>
                Start the tour
              </button>
              <button className="linkish" onClick={close}>
                Not now
              </button>
            </div>
          </>
        )}

        {step && (
          <>
            <div aria-live="polite">
              <h2 className="tour-title">
                {done && <span className="tour-tick" aria-hidden="true" />}
                {step.title}
              </h2>
              <p className="tour-text">{done ? step.doneText : step.text}</p>
            </div>
            <code className="tour-call">{step.call}</code>
            <div className="tour-actions">
              {done ? (
                <button className="btn primary small" onClick={next}>
                  {t.step < STEPS.length - 1 ? "Next" : "Finish"}
                </button>
              ) : (
                <button className="btn small" onClick={() => go(step)}>
                  Show me
                </button>
              )}
              <button className="linkish" onClick={close}>
                End the tour
              </button>
            </div>
          </>
        )}

        {t.phase === "end" && (
          <>
            <h2 className="tour-title">That's the protocol</h2>
            <p className="tour-text">
              Five calls to one realm, and a check anyone can repeat. Here they ran in your browser; on a chain each one is a transaction.
            </p>
            <div className="tour-actions">
              <a className="btn primary small" href={`#/u/${H}`} onClick={close}>
                Open Ada's passport
              </a>
              <button className="linkish" onClick={close}>
                Close
              </button>
            </div>
          </>
        )}
      </aside>
    </>
  );
}

/** "Take the tour" from anywhere (the sandbox banner). */
export function openTourInvite() {
  setTour({ phase: "invite", step: 0 });
}
