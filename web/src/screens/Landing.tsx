import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { CountUp, Roll, Words } from "../components/Motion";
import { Birth } from "./Birth";
import { Dropdown } from "../components/Dropdown";
import { Seal, identityInputs, inputsOf, useRingFocus, type SealInputs, type SealTone } from "../components/Seal";
import { api, isAddress, type Attestation, type Stats } from "../lib/api";
import { REALM } from "../lib/config";
import { displayState, shortAddr } from "../lib/format";
import { ScrollTrigger, finePointer, gsap, introDone } from "../lib/motion";
import { useApp, useLoad } from "../state";

/* Example values. They only seed the drawings and are labelled as examples on the page. */
const EX = {
  issuers: [
    {
      name: "Gnome Tavern Hackathon",
      address: "g1mzsee8jkzazde9d34grhesyagucys4l2exn9fa",
    },
    {
      name: "Kyiv Gno Study Group",
      address: "g1q3dzpjrvvmrvfjfzu7eq6mmzw0kyfsqf2t5uh2",
    },
    {
      name: "Realm Builders DAO",
      address: "g1r8u6l2qz6xk0jx5w4x9e6d2h4cmq7v9p0s3nfa",
    },
  ],
  holders: [
    { name: "Ada", address: "g1gvm5a2dw8c974c5f4x5uuppxxzc0e42ak368z5" },
    { name: "Marko", address: "g1hd3gwzevxwf0a3d2xlgz6tymzk5ujmd3uxsxkd" },
    { name: "Olena", address: "g1z0q6fd7frdp2r5rds0xte0lkcz3e62jeseg905" },
  ],
};
const SPECIMEN: SealInputs = {
  kind: "hackathon.builder",
  issuer: EX.issuers[0].address,
  record: 7,
  holder: EX.holders[0].address,
};

const motionOn = () => document.documentElement.classList.contains("motion");

export function Landing() {
  const { address, connect, connecting, profile } = useApp();
  const [introIn, setIntroIn] = useState(() => !motionOn());
  const root = useRef<HTMLDivElement>(null);

  // the hero plays once the preloader (or the page curtain) has lifted
  useEffect(() => {
    let on = true;
    const t = window.setTimeout(() => on && setIntroIn(true), 3200);
    introDone.then(() => on && setIntroIn(true));
    return () => {
      on = false;
      window.clearTimeout(t);
    };
  }, []);

  useScenes(root);

  return (
    <div className="landing" ref={root}>
      <section className={`hero${introIn ? " is-in" : ""}`}>
        <div className="hero-copy">
          <h1 className="hero-title">
            <span className="ht-line">
              <Words text="Achievements," />
            </span>
            <span className="ht-line ht-2">
              <Words text="on the record." from={1} />
            </span>
          </h1>
          <p className="hero-lede" data-reveal="lines" data-reveal-delay="0.35">
            Communities issue credentials to your Gno address. You choose which ones join your passport, and any contract can check them on-chain,
            without asking a server.
          </p>
          <div className="hero-actions">
            {address ? (
              <a className="btn primary large" href="#/passport" data-magnetic>
                <Roll text={profile ? "Open my passport" : "Create my passport"} />
              </a>
            ) : (
              <button className="btn primary large" onClick={connect} disabled={connecting} data-magnetic>
                <Roll text={connecting ? "Connecting…" : "Connect wallet"} />
              </button>
            )}
            <a className="btn large" href="#/verify" data-magnetic>
              <Roll text="Verify a credential" />
            </a>
          </div>
        </div>
        <Specimen />
        <div className="hero-foot">
          <Register />
        </div>
      </section>

      <Statement />
      <Birth inputs={SPECIMEN} />
      <MarkLab />
      <Life />
      <Ask />
      <KindsIndex />
      <Limits />
      <GnoLand />
      <Lookup />
    </div>
  );
}

const pad4 = (n: number) => String(n).padStart(4, "0");
const REG_SHOW = 8;

/** The counts as one sentence, so an empty register reads as a beginning, not as a row of zeros. */
function registerLine(s: Stats) {
  const n = (v: number) => (
    <b className="reg-n">
      <CountUp value={v} />
    </b>
  );
  const pl = (v: number, one: string, many: string) => (v === 1 ? one : many);
  const admitted = (
    <>
      {n(s.issuers)} {pl(s.issuers, "issuer is", "issuers are")} admitted to send {s.accepted ? "more" : "the first one"}.
    </>
  );
  if (!s.accepted) return <>No mark has been stamped yet. {admitted}</>;
  return (
    <>
      So far {n(s.accepted)} {pl(s.accepted, "mark has", "marks have")} been stamped into {n(s.profiles)} {pl(s.profiles, "passport", "passports")}
      {s.revoked ? (
        <>
          , and {n(s.revoked)} {pl(s.revoked, "was", "were")} later revoked
        </>
      ) : null}
      . {admitted}
    </>
  );
}

/**
 * The register under the hero: the latest records drawn as their own marks, oldest to newest,
 * ending on the empty place where the next record will be written. Each mark opens its record.
 */
function Register() {
  const { net, stats, health } = useApp();
  const live = health.state === "ok" && stats ? stats : null;
  const total = live?.attestations ?? 0;
  const shown = Math.min(REG_SHOW, total);
  const recent = useLoad(
    () => (live && shown ? Promise.all(Array.from({ length: shown }, (_, i) => api.attestation(net, total - shown + 1 + i))) : Promise.resolve([])),
    [net, live ? total : -1],
  );
  const rows = (recent.data ?? []).filter((a): a is Attestation => !!a);
  return (
    <section className="reg-sheet" aria-label="The register">
      <div className="reg-head">
        <p className="reg-line">{live ? registerLine(live) : "Reading the register…"}</p>
      </div>
      <div className="reg-body">
      <ol className="reg-strip" data-reveal="stagger" style={{ ["--n" as string]: rows.length } as CSSProperties}>
        {rows.map((a) => {
          const st = displayState(a);
          return (
            <li key={a.id} className={`reg-item tone-${st.tone}`}>
              <a href={`#/a/${a.id}`} className="reg-link" title={`${a.title} · ${a.kind}`}>
                <span className="reg-seal">
                  <Seal inputs={inputsOf(a)} tone={st.tone} wire={st.tone === "pending" || st.tone === "ended"} size="100%" draw={false} />
                </span>
                <span className="reg-no">No. {pad4(a.id)}</span>
                <span className="reg-state">{st.label}</span>
              </a>
            </li>
          );
        })}
      </ol>
      </div>
    </section>
  );
}

/** The hero object: one record drawn large, with each ring labelled like a technical plate. */
function Specimen() {
  const callouts: {
    ring: number;
    cls: string;
    k: string;
    v: string;
    d: string;
    dot: [number, number];
  }[] = [
    {
      ring: 0,
      cls: "c-tl",
      k: "Kind",
      v: SPECIMEN.kind,
      d: "M-64.3 -57.9 L-112 -104 L-150 -104",
      dot: [-64.3, -57.9],
    },
    {
      ring: 1,
      cls: "c-tr",
      k: "Issuer",
      v: shortAddr(SPECIMEN.issuer),
      d: "M55.6 -43.5 L112 -104 L150 -104",
      dot: [55.6, -43.5],
    },
    {
      ring: 2,
      cls: "c-br",
      k: "Record",
      v: "No. 0007",
      d: "M42.6 33.3 L112 104 L150 104",
      dot: [42.6, 33.3],
    },
    {
      ring: 3,
      cls: "c-bl",
      k: "Holder",
      v: shortAddr(SPECIMEN.holder),
      d: "M-30 23.5 L-112 104 L-150 104",
      dot: [-30, 23.5],
    },
  ];
  const { ring, handlers, item } = useRingFocus();
  const fig = useRef<HTMLElement>(null);

  // the outer and third rings lean after the pointer like the bezels of a dial; the other two
  // belong to the scroll scene, so the two motions never fight over one ring
  useEffect(() => {
    const el = fig.current;
    if (!el || !finePointer() || !motionOn()) return;
    const r0 = el.querySelector(".specimen-seal .seal-ring.r0");
    const r2 = el.querySelector(".specimen-seal .seal-ring.r2");
    if (!r0 || !r2) return;
    gsap.set([r0, r2], { svgOrigin: "0 0" });
    const q0 = gsap.quickTo(r0, "rotation", { duration: 1.6, ease: "power3" });
    const q2 = gsap.quickTo(r2, "rotation", { duration: 2, ease: "power3" });
    const move = (e: PointerEvent) => {
      const nx = e.clientX / window.innerWidth - 0.5;
      const ny = e.clientY / window.innerHeight - 0.5;
      q0(nx * 22 + ny * 8);
      q2(-nx * 16 - ny * 10);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      gsap.killTweensOf([r0, r2]);
    };
  }, []);

  return (
    <figure className="specimen" aria-label="Specimen: the mark of one example credential" ref={fig} data-ring={ring ?? undefined} {...handlers}>
      <SpecimenGuides />
      <div className="specimen-seal">
        <Seal inputs={SPECIMEN} tone="valid" size="100%" rim />
      </div>
      <svg className="specimen-lines" viewBox="-150 -150 300 300" aria-hidden="true">
        {callouts.map((c, i) => (
          <g key={c.ring} className={ring === c.ring ? "on" : ""} style={{ ["--i" as string]: i } as CSSProperties}>
            <path d={c.d} pathLength={1} />
            <circle r="1.8" cx={c.dot[0]} cy={c.dot[1]} />
          </g>
        ))}
      </svg>
      {callouts.map((c, i) => (
        <span
          key={c.ring}
          className={`callout ${c.cls}${ring === c.ring ? " on" : ""}`}
          style={{ ["--i" as string]: i } as CSSProperties}
          {...item(c.ring)}
        >
          <span className="callout-k">{c.k}</span>
          <span className="callout-v mono">{c.v}</span>
        </span>
      ))}
      <figcaption>Specimen. An example record, not read from chain.</figcaption>
    </figure>
  );
}

/** A faint protractor ring behind the specimen. */
const GUIDE_TICKS = (() => {
  let d = "";
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const long = i % 9 === 0;
    const r0 = 113;
    const r1 = long ? 119 : 115.5;
    d += `M${(r0 * Math.sin(a)).toFixed(2)} ${(-r0 * Math.cos(a)).toFixed(2)}L${(r1 * Math.sin(a)).toFixed(2)} ${(-r1 * Math.cos(a)).toFixed(2)}`;
  }
  return d;
})();

function SpecimenGuides() {
  return (
    <svg className="specimen-guides" viewBox="-150 -150 300 300" aria-hidden="true">
      <circle className="g-circle" r="124" />
      <path className="g-ticks" d={GUIDE_TICKS} />
    </svg>
  );
}

const STATEMENT: string[] = [
  "A",
  "credential",
  "is",
  "a",
  "promise",
  "someone",
  "made",
  "about",
  "you.",
  "ProofPass",
  "writes",
  "it",
  "down",
  "where",
  "anyone",
  "can",
  "check",
  "it,",
  "and",
  "where",
  "no",
  "one",
  "can",
  "quietly",
  "change",
  "it.",
];

function Statement() {
  return (
    <section className="statement" aria-label="Statement">
      <div className="statement-mark" aria-hidden="true">
        <Seal inputs={{ ...SPECIMEN, record: 1 }} tone="valid" wire size="100%" draw={false} rim />
      </div>
      <div className="statement-inner">
        <p className="statement-text">
          {STATEMENT.map((w, i) => (
            <span key={i} className="sw">
              {w}{" "}
            </span>
          ))}
        </p>
      </div>
    </section>
  );
}

/** Change any input and only the ring it feeds is redrawn. */
/** What each ring of the lab's mark is drawn from, shown under the seal while a word is pointed at. */
const LAB_RING = ["Outer ring: the kind", "Second ring: the issuer", "Third ring: the record number", "Inner ring: the holder"];

/**
 * The lab: one sentence about a credential, where every word you can change feeds one ring of the
 * mark beside it. Pointing at a word (or its ring) fades the other three rings.
 */
function MarkLab() {
  const [kind, setKind] = useState("hackathon.builder");
  const [issuer, setIssuer] = useState(EX.issuers[0].address);
  const [record, setRecord] = useState(7);
  const [holder, setHolder] = useState(EX.holders[0].address);
  const { ring: focus, setRing: setFocus, handlers } = useRingFocus();
  const k = kind.trim().toLowerCase() || "?";
  const inputs: SealInputs = { kind: k, issuer, record, holder };
  // a word lights its ring while pointed at or focused; an open list holds it until it closes
  const [held, setHeld] = useState<number | null>(null);
  const tok = (i: number) => ({
    className: `lab-tok${(held ?? focus) === i ? " on" : ""}`,
    onPointerEnter: () => setFocus(i),
    onPointerLeave: () => setFocus(null),
    onFocus: () => setFocus(i),
    onBlur: () => setFocus(null),
  });
  const lit = held ?? focus;
  return (
    <section className="lab" aria-labelledby="lab-h" data-ring={lit ?? undefined}>
      <div className="lab-copy">
        <h2 id="lab-h" data-reveal="words">
          <Words text="Change one letter, get another mark." />
        </h2>
        <p className="lab-lede" data-reveal="lines">
          Every word you can change below feeds one ring. Change it and only that ring is redrawn, by the same code the passport runs.
        </p>
        <p className="lab-sentence" data-reveal="up">
          A{" "}
          <span {...tok(0)}>
            <input
              className="lab-kind"
              value={kind}
              maxLength={40}
              spellCheck={false}
              onChange={(e) => setKind(e.target.value)}
              aria-label="Kind"
              style={{ width: `${Math.max(3, kind.length) + 0.6}ch` }}
            />
          </span>{" "}
          mark from{" "}
          <span {...tok(1)}>
            <Dropdown
              variant="inline"
              label="Issuer"
              value={issuer}
              options={EX.issuers.map((x) => ({ value: x.address, label: x.name }))}
              onChange={setIssuer}
              onOpenChange={(o) => setHeld(o ? 1 : null)}
            />
          </span>
          , record{" "}
          <span {...tok(2)}>
            <span className="lab-rec">
              <button type="button" onClick={() => setRecord((r) => Math.max(1, r - 1))} aria-label="Previous record number">
                −
              </button>
              <output aria-live="polite" aria-label="Record number">
                {String(record).padStart(4, "0")}
              </output>
              <button type="button" onClick={() => setRecord((r) => Math.min(9999, r + 1))} aria-label="Next record number">
                +
              </button>
            </span>
          </span>
          , held by{" "}
          {/* the full stop stays with the last word when the line wraps */}
          <span className="nowrap">
            <span {...tok(3)}>
              <Dropdown
                variant="inline"
                label="Holder"
                value={holder}
                options={EX.holders.map((x) => ({ value: x.address, label: x.name }))}
                onChange={setHolder}
                onOpenChange={(o) => setHeld(o ? 3 : null)}
              />
            </span>
            .
          </span>
        </p>
      </div>
      <figure className="lab-figure" data-reveal="seal" {...handlers}>
        <div className="lab-seal">
          <Seal inputs={inputs} tone="valid" size="100%" rim />
        </div>
        <figcaption className="lab-cap" aria-live="polite">
          {lit === null ? "Point at a word to see the ring it draws." : LAB_RING[lit]}
        </figcaption>
      </figure>
    </section>
  );
}

const STATES: {
  n: string;
  word: string;
  tone: SealTone;
  wire?: boolean;
  text: string;
  code: string[];
}[] = [
  {
    n: "01",
    word: "Offered",
    tone: "pending",
    wire: true,
    text: "An admitted issuer offers a credential to your address. It waits in your inbox as an outline, until you decide.",
    code: ["OfferAttestation(holder,", '  "hackathon.builder", …)'],
  },
  {
    n: "02",
    word: "Stamped",
    tone: "valid",
    text: "You accept it with your own signature, and only then is it drawn into your passport. Declining closes it for good.",
    code: ["AcceptAttestation(7)"],
  },
  {
    n: "03",
    word: "Checked",
    tone: "valid",
    text: "Any contract asks the registry directly. The answer comes from chain state, not from our server. There isn't one.",
    code: ["HasValidCredential(holder,", '  issuer, "hackathon.builder")', "// true"],
  },
  {
    n: "04",
    word: "Revoked",
    tone: "revoked",
    text: "The issuer can revoke it. The mark stays in your history, cut through, and every check fails from that block on.",
    code: ["RevokeAttestation(7)", "// HasValidCredential → false"],
  },
];

function Life() {
  return (
    <section className="life" aria-labelledby="life-h">
      <div className="life-pin">
        <header className="life-head">
          <h2 id="life-h" data-reveal="words">
            <Words text="Offered, stamped, checked, revoked." />
          </h2>
        </header>
        <div className="life-track">
          {STATES.map((s, i) => (
            <article key={s.n} className={`life-plate tone-${s.tone}`} data-reveal="seal" style={{ ["--i" as string]: i } as CSSProperties}>
              <div className="lp-seal">
                <Seal inputs={SPECIMEN} tone={s.tone} wire={s.wire} size="100%" rim />
                {s.word === "Checked" && <span className="lp-scan" aria-hidden="true" />}
              </div>
              <div className="lp-text">
                <h3>{s.word}</h3>
                <p>{s.text}</p>
                <pre className="lp-code">{s.code.join("\n")}</pre>
              </div>
            </article>
          ))}
        </div>
        <div className="life-progress" aria-hidden="true">
          <i />
        </div>
      </div>
    </section>
  );
}

function Ask() {
  const lines: { t: string; c?: string }[] = [
    { t: `import "${REALM}"`, c: "kw" },
    { t: "" },
    { t: "// inside your realm: one call, no server", c: "cm" },
    {
      t: 'ok := proofpass.HasValidCredential(holder, issuer, "hackathon.builder")',
    },
    { t: "// ok == true", c: "ok" },
    { t: "" },
    { t: "// the issuer revokes record 7; one block later:", c: "cm" },
    {
      t: 'valid, reason, id := proofpass.CheckCredential(holder, issuer, "hackathon.builder")',
    },
    { t: '// valid == false, reason == "revoked", id == 7', c: "no" },
  ];
  return (
    <section className="ask" aria-labelledby="ask-h">
      <div className="ask-mark" aria-hidden="true">
        <Seal
          inputs={{
            kind: "any.contract",
            issuer: REALM,
            record: 7,
            holder: "the.lounge",
          }}
          tone="valid"
          wire
          size="100%"
          draw={false}
          rim
        />
      </div>
      <div className="ask-inner">
        <div className="ask-copy">
          <h2 id="ask-h" data-reveal="words">
            <Words text="Any contract can ask." />
          </h2>
          <p data-reveal="lines">
            A hackathon lounge, a DAO vote, a grants round: any realm on Gno.land can gate on a credential with one read. Revoke it, and the door
            closes on the next call, without anyone touching the lounge.
          </p>
          <div data-reveal="up">
            <a className="btn on-blue large" href="#/verify" data-magnetic>
              <Roll text="Run a check" />
            </a>
          </div>
        </div>
        <div className="console" role="figure" aria-label="Example Gno code">
          <div className="console-bar" aria-hidden="true">
            <span className="mono">lounge.gno</span>
            <span className="mono">a third-party realm</span>
          </div>
          <pre data-reveal="stagger">
            {lines.map((l, i) => (
              <span key={i} className={`cl${l.c ? ` cl-${l.c}` : ""}`}>
                {l.t || " "}
              </span>
            ))}
          </pre>
        </div>
      </div>
    </section>
  );
}

const KINDS: { slug: string; title: string; by: number; rec: number }[] = [
  { slug: "hackathon.builder", title: "Hackathon Builder", by: 0, rec: 7 },
  { slug: "course.completed", title: "Gno Fundamentals", by: 1, rec: 12 },
  { slug: "dao.contributor", title: "Core Contributor", by: 2, rec: 31 },
  { slug: "workshop.speaker", title: "Workshop Speaker", by: 1, rec: 44 },
  { slug: "hackathon.mentor", title: "Mentor", by: 0, rec: 58 },
  { slug: "grant.recipient", title: "Grant Recipient", by: 2, rec: 63 },
];

/** A register of example kinds. On a mouse, the row's mark follows the pointer. */
function KindsIndex() {
  const [hover, setHover] = useState<number | null>(null);
  const follower = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = follower.current;
    if (!el || !finePointer()) return;
    const x = gsap.quickTo(el, "x", { duration: 0.55, ease: "power3" });
    const y = gsap.quickTo(el, "y", { duration: 0.55, ease: "power3" });
    const move = (e: PointerEvent) => {
      x(e.clientX);
      y(e.clientY);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);
  const k = hover === null ? null : KINDS[hover];
  return (
    <section className={`kinds${hover !== null ? " is-hovering" : ""}`} aria-labelledby="kinds-h">
      <header className="kinds-head">
        <h2 id="kinds-h" data-reveal="words">
          <Words text="Kinds in use" />
        </h2>
        <p className="dim" data-reveal="lines">
          Examples. Issuers name their own kinds, and a verifier matches the exact slug.
        </p>
      </header>
      <ul className="kinds-list" data-reveal="stagger" onMouseLeave={() => setHover(null)}>
        {KINDS.map((x, i) => (
          <li key={x.slug} onMouseEnter={() => setHover(i)} className={hover === i ? "on" : ""}>
            <span className="k-slug">{x.slug}</span>
            <span className="k-title">{x.title}</span>
            <span className="k-by">{EX.issuers[x.by].name}</span>
            <span className="k-seal" aria-hidden="true">
              <Seal
                inputs={{
                  kind: x.slug,
                  issuer: EX.issuers[x.by].address,
                  record: x.rec,
                  holder: EX.holders[0].address,
                }}
                size={44}
                draw={false}
              />
            </span>
          </li>
        ))}
      </ul>
      <div className="kinds-follower" ref={follower} aria-hidden="true">
        <div className="kf-inner">
          {k && (
            <Seal
              key={k.slug}
              inputs={{
                kind: k.slug,
                issuer: EX.issuers[k.by].address,
                record: k.rec,
                holder: EX.holders[0].address,
              }}
              size={240}
            />
          )}
        </div>
      </div>
    </section>
  );
}

function Limits() {
  return (
    <section className="limits" aria-labelledby="lim-h">
      <div className="limits-head">
        <div>
          <h2 id="lim-h" data-reveal="words">
            <Words text="What a mark proves" />
          </h2>
        </div>
        {/* one mark cut in two: the half that inks in is what it proves, the outline is what it can't */}
        <div className="limits-mark" data-reveal="seal" aria-hidden="true">
          <div className="lm-half lm-yes">
            <Seal inputs={SPECIMEN} tone="valid" size="100%" />
          </div>
          <div className="lm-half lm-no">
            <Seal inputs={SPECIMEN} tone="ended" wire size="100%" draw={false} />
          </div>
          <span className="lm-cut" />
        </div>
      </div>
      <div className="limits-cols">
        <div className="limits-col">
          <h3>Proves</h3>
          <ol data-reveal="stagger">
            <li>Which address issued it, and that the registry admitted that issuer.</li>
            <li>That the holder accepted it, with their own signature.</li>
            <li>Whether it holds right now: not revoked, not expired, issuer not suspended.</li>
          </ol>
        </div>
        <div className="limits-col is-not">
          <h3>Doesn't prove</h3>
          <ol data-reveal="stagger">
            <li>That the event happened. The issuer vouches for that, publicly.</li>
            <li>Who the holder is offline. An address is not an identity.</li>
            <li>That you should trust the issuer. Every verifier picks its own.</li>
          </ol>
        </div>
      </div>
    </section>
  );
}

/* ——— Gno.land and the hackathon ———
   What the chain gives ProofPass, and where the entry stands. ENTRY is the honest state of the
   work: update it when the Onyx and mainnet deployments and the submission happen (and not before). */
const GNO_FACTS = [
  {
    title: "Its code lives on the chain",
    text: "A realm is published as source. Anyone can read the rules that decide whether a mark is valid.",
    code: REALM,
  },
  {
    title: "Realms call realms",
    text: "A lounge, a vote or a grants round imports ProofPass and asks in one call, with no server in between.",
    code: "proofpass.HasValidCredential(holder, issuer, kind)",
  },
  {
    title: "It renders itself",
    text: "The realm draws its own registry page, so it can be read in gnoweb without this app.",
    code: "func Render(path string) string",
  },
];
const ENTRY: { text: string; done: boolean }[] = [
  { text: "Registry realm, with 15 tests", done: true },
  { text: "A demo realm that gates on a credential", done: true },
  { text: "This web app, run end to end on a local chain", done: true },
  { text: "Deployment to the Onyx testnet", done: false },
  { text: "Deployment to Gno.land mainnet", done: false },
  { text: "Submission on DoraHacks", done: false },
];
const HACKATHON_URL = "https://dorahacks.io/hackathon/gnome-tavern";

function GnoLand() {
  return (
    <section className="gno" aria-labelledby="gno-h">
      <header className="gno-head">
        <h2 id="gno-h" data-reveal="words">
          <Words text="Built on Gno.land, for Gnome Tavern." />
        </h2>
        <p className="gno-lede" data-reveal="lines">
          Gno.land is a chain whose contracts are written in Gno, a dialect of Go. ProofPass is one of those contracts, built for the Gnome Tavern hackathon on DoraHacks.
        </p>
      </header>
      <div className="gno-body">
        <ul className="gno-facts" data-reveal="stagger">
          {GNO_FACTS.map((f) => (
            <li key={f.title}>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
              <code className="gno-code">{f.code}</code>
            </li>
          ))}
        </ul>
        <div className="gno-entry" data-reveal="up">
          <figure className="gno-mark" data-reveal="seal">
            <Seal
              inputs={{ kind: "hackathon.entry", issuer: "gnome.tavern", record: 1, holder: REALM }}
              tone="pending"
              wire
              size="100%"
              rim
            />
          </figure>
          <div className="gno-entry-copy">
            <h3>Our entry</h3>
            <p>What goes in: the registry realm, a demo realm that checks a credential, and this web app.</p>
            <ol className="gno-status">
              {ENTRY.map((e) => (
                <li key={e.text} className={e.done ? "is-done" : "is-next"}>
                  <span className="sr-only">{e.done ? "Done: " : "Next: "}</span>
                  {e.text}
                </li>
              ))}
            </ol>
            <p className="gno-links">
              <a href={HACKATHON_URL} target="_blank" rel="noreferrer">
                The hackathon on DoraHacks
              </a>
              <a href="https://docs.gno.land/" target="_blank" rel="noreferrer">
                Gno.land docs
              </a>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

function Lookup() {
  const { net } = useApp();
  const [lookup, setLookup] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const v = lookup.trim();
  const ok = isAddress(v);
  // a whole address: read the passport, so the mark drawn here is the one its page shows
  const who = useLoad(() => (ok ? api.profile(net, v) : Promise.resolve(null)), [net, ok ? v : ""]);
  const name = ok ? who.data?.displayName : undefined;
  const note = !v
    ? ""
    : !ok
      ? `${Math.min(v.length, 40)} of 40 characters`
      : who.loading
        ? "Reading the registry…"
        : name
          ? name
          : "No passport at this address yet";
  return (
    <section className="lookup" aria-labelledby="lookup-label">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!isAddress(lookup)) {
            setErr("That isn't a Gno address. It starts with g1 and has 40 characters.");
            return;
          }
          window.location.hash = `#/u/${lookup.trim()}`;
        }}
      >
        <div className="lookup-head">
          <div className="lookup-head-text">
            <label htmlFor="lookup" id="lookup-label" className="lookup-title">
              Open anyone's passport.
            </label>
          </div>
          <div className={`lookup-mark${v ? "" : " is-empty"}${ok ? " is-ok" : ""}${name ? " has-name" : ""}`}>
            <span className="lookup-seal" aria-hidden="true">
              <Seal
                inputs={identityInputs(v || "g1", name)}
                tone={ok ? "ink" : "ended"}
                wire={!ok}
                size="100%"
                draw={false}
              />
            </span>
            <span className="lookup-note mono" aria-live="polite">
              {note}
            </span>
          </div>
        </div>
        <div className="lookup-row">
          <input
            id="lookup"
            className="mono"
            placeholder="g1…"
            value={lookup}
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => {
              setLookup(e.target.value);
              setErr(null);
            }}
          />
          <button className="btn primary large" data-magnetic>
            <Roll text="Open" />
          </button>
        </div>
        {err && <span className="field-error">{err}</span>}
        <p className="dim small">Reading a passport needs no wallet. Issuers are admitted by a registry admin in this version.</p>
      </form>
    </section>
  );
}

/* ——— scroll scenes ——— */

function useScenes(root: RefObject<HTMLDivElement>) {
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !motionOn()) return;
    const mm = gsap.matchMedia();
    const ctx = gsap.context(() => {
      // hero: the specimen turns as you leave it; two rings counter-rotate like a dial
      const hero = {
        trigger: ".hero",
        start: "top top",
        end: "bottom top",
        scrub: 0.8,
      };
      gsap.to(".specimen-seal", {
        rotation: 48,
        ease: "none",
        scrollTrigger: hero,
      });
      gsap.to(".specimen-seal .seal-ring.r1", {
        rotation: -70,
        svgOrigin: "0 0",
        ease: "none",
        scrollTrigger: hero,
      });
      gsap.to(".specimen-seal .seal-ring.r3", {
        rotation: -110,
        svgOrigin: "0 0",
        ease: "none",
        scrollTrigger: hero,
      });
      gsap.to(".hero-copy", {
        yPercent: -14,
        ease: "none",
        scrollTrigger: hero,
      });

      // statement: words ink in as the paragraph passes the middle of the screen
      gsap.fromTo(
        ".statement .sw",
        { opacity: 0.12 },
        {
          opacity: 1,
          stagger: 0.12,
          ease: "none",
          scrollTrigger: {
            trigger: ".statement-text",
            start: "top 78%",
            end: "bottom 45%",
            scrub: 0.6,
          },
        },
      );

      // the two watermark seals turn slowly as their sections pass
      gsap.fromTo(
        ".statement-mark .seal",
        { rotation: -24 },
        {
          rotation: 30,
          ease: "none",
          scrollTrigger: {
            trigger: ".statement",
            start: "top bottom",
            end: "bottom top",
            scrub: 1,
          },
        },
      );
      gsap.fromTo(
        ".ask-mark .seal",
        { rotation: 20 },
        {
          rotation: -36,
          ease: "none",
          scrollTrigger: {
            trigger: ".ask",
            start: "top bottom",
            end: "bottom top",
            scrub: 1,
          },
        },
      );

      // composable: the blue opens out of a disc, like a seal pressed onto the page
      gsap.fromTo(
        ".ask",
        { clipPath: "circle(18% at 50% 50%)" },
        {
          clipPath: "circle(75% at 50% 50%)",
          ease: "none",
          scrollTrigger: {
            trigger: ".ask",
            start: "top 95%",
            end: "top 15%",
            scrub: 0.6,
          },
        },
      );

      // lifecycle: a horizontal register you scroll through, on wide screens only
      mm.add("(min-width: 861px)", () => {
        const track = el.querySelector<HTMLElement>(".life-track");
        if (!track) return;
        const dist = () => Math.max(0, track.scrollWidth - track.clientWidth);
        gsap.to(track, {
          x: () => -dist(),
          ease: "none",
          scrollTrigger: {
            trigger: ".life",
            start: "top top",
            end: "bottom bottom",
            scrub: 0.7,
            invalidateOnRefresh: true,
          },
        });
        gsap.fromTo(
          ".life-progress i",
          { scaleX: 0 },
          {
            scaleX: 1,
            ease: "none",
            scrollTrigger: {
              trigger: ".life",
              start: "top top",
              end: "bottom bottom",
              scrub: 0.3,
            },
          },
        );
      });
    }, el);
    const r = requestAnimationFrame(() => ScrollTrigger.refresh());
    return () => {
      cancelAnimationFrame(r);
      mm.revert();
      ctx.revert();
    };
  }, [root]);
}
