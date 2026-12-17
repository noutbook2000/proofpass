import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { TxSheet } from "./components/TxSheet";
import { Curtain, Magnetic, Preloader, Roll, SoundToggle, StampMoment, Words } from "./components/Motion";
import { ScrollTrigger, lockScroll, runSwapHooks, scrollToTop, transitionTo } from "./lib/motion";
import { shortAddr } from "./lib/format";
import { LIVE_URL, NETWORKS, REALM, SANDBOX_URL, type NetworkId } from "./lib/config";
import { IdentitySeal, Logo, Seal } from "./components/Seal";
import { PageHead } from "./components/ui";
import { Dropdown } from "./components/Dropdown";
import { hasWallet } from "./lib/wallet";
import { ROLES, SANDBOX, currentRole, onSandboxChange, resetSandbox, setRole, type Role } from "./lib/sandbox";
import { Tour, openTourInvite } from "./components/Tour";
import { Admin } from "./screens/Admin";
import { Inbox, usePendingCount } from "./screens/Inbox";
import { IssuerDesk } from "./screens/Issuer";
import { Landing } from "./screens/Landing";
import { MyPassport, PublicPassport } from "./screens/Passport";
import { RecordPage } from "./screens/Record";
import { Verify } from "./screens/Verify";
import { useApp } from "./state";
import { isolate } from "./lib/a11y";

// The setup page that deploys the realms (screens/Deploy.tsx) exists only under `npm run dev`
// against a real chain; production builds drop it, contract sources and all.
const DEPLOY_PAGE = import.meta.env.DEV && !SANDBOX;
const Deploy = DEPLOY_PAGE ? lazy(() => import("./screens/Deploy")) : null;

export type Route =
  | { name: "home" }
  | { name: "passport" }
  | { name: "inbox" }
  | { name: "issuer" }
  | { name: "verify"; params: URLSearchParams }
  | { name: "admin" }
  | { name: "user"; address: string }
  | { name: "record"; id: number }
  | { name: "deploy" }
  | { name: "missing" };

function parse(hash: string): Route {
  const [path, query = ""] = hash.replace(/^#/, "").split("?");
  const parts = path.split("/").filter(Boolean);
  switch (parts[0]) {
    case undefined:
      return { name: "home" };
    case "passport":
      return { name: "passport" };
    case "inbox":
      return { name: "inbox" };
    case "issuer":
      return { name: "issuer" };
    case "verify":
      return { name: "verify", params: new URLSearchParams(query) };
    case "admin":
      return { name: "admin" };
    case "u":
      return parts[1] ? { name: "user", address: parts[1] } : { name: "missing" };
    case "a":
      return parts[1] && /^\d+$/.test(parts[1]) ? { name: "record", id: Number(parts[1]) } : { name: "missing" };
    case "deploy":
      return DEPLOY_PAGE ? { name: "deploy" } : { name: "missing" };
  }
  return { name: "missing" };
}

const ROUTE_LABEL: Record<Route["name"], string> = {
  home: "ProofPass",
  passport: "Passport",
  inbox: "Inbox",
  issuer: "Issuer desk",
  verify: "Verify",
  admin: "Registry",
  user: "Passport",
  record: "Record",
  deploy: "Deploy",
  missing: "Not found",
};


/** The tab title: the start page keeps the one from index.html, the rest name their screen. */
const BASE_TITLE = document.title;
function pageTitle(r: Route): string {
  if (r.name === "home") return BASE_TITLE;
  if (r.name === "record") return `Record No. ${String(r.id).padStart(4, "0")} · ProofPass`;
  if (r.name === "user") return `Passport ${shortAddr(r.address)} · ProofPass`;
  return `${ROUTE_LABEL[r.name]} · ProofPass`;
}

export function useRoute(): Route {
  const [r, setR] = useState(() => parse(window.location.hash));
  const current = useRef(r.name);
  useEffect(() => {
    const on = () => {
      const next = parse(window.location.hash);
      const swap = () => {
        current.current = next.name;
        runSwapHooks();
        setR(next);
        scrollToTop();
        requestAnimationFrame(() => ScrollTrigger.refresh());
      };
      // a new screen gets the curtain; new parameters on the same screen just swap
      if (next.name === current.current) swap();
      else transitionTo(swap);
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return r;
}

export const go = (h: string) => {
  window.location.hash = h;
};

type NavItem = { label: string; href: string; name: Route["name"] };
const NAV: NavItem[] = [
  { label: "Passport", href: "#/passport", name: "passport" },
  { label: "Inbox", href: "#/inbox", name: "inbox" },
  { label: "Verify", href: "#/verify", name: "verify" },
  { label: "Issuer desk", href: "#/issuer", name: "issuer" },
  { label: "Registry", href: "#/admin", name: "admin" },
];

/** Phones: one button opens the sections as a full sheet of signature blue. */
function MobileMenu({ route, items, pending }: { route: Route; items: NavItem[]; pending: number }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => setOpen(false), [route]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      btn.current?.focus();
    };
    window.addEventListener("keydown", esc);
    lockScroll(true);
    // only the sheet and its Close button take focus while it covers the page
    const menu = document.getElementById("mobile-menu");
    const release = btn.current && menu ? isolate([btn.current, menu]) : () => {};
    return () => {
      window.removeEventListener("keydown", esc);
      lockScroll(false);
      release();
    };
  }, [open]);
  return (
    <>
      <button ref={btn} className="menu-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="mobile-menu">
        <span className="menu-btn-lines" aria-hidden="true">
          <i />
          <i />
        </span>
        {open ? "Close" : "Menu"}
      </button>
      {open && (
        <nav id="mobile-menu" className="mmenu" aria-label="Sections">
          <ol>
            <li style={{ ["--i" as string]: 0 }}>
              <a href="#/">Start</a>
            </li>
            {items.map((t, i) => (
              <li key={t.href} style={{ ["--i" as string]: i + 1 }}>
                <a href={t.href} aria-current={route.name === t.name ? "page" : undefined}>
                  {t.label}
                  {t.name === "inbox" && pending > 0 && <sup>{pending}</sup>}
                </a>
              </li>
            ))}
          </ol>
          <div className="mmenu-bottom">
            <SoundToggle className="mmenu-sound" withLabel />
            <p className="mmenu-foot mono">{REALM}</p>
          </div>
        </nav>
      )}
    </>
  );
}

function NetworkStatus() {
  const { net, health } = useApp();
  const label =
    health.state === "ok"
      ? "Connected to RPC"
      : health.state === "checking"
        ? "Checking RPC"
        : health.state === "mismatch"
          ? `RPC reports chain ${health.got}`
          : "RPC unavailable";
  // no dot while all is well: a red one only when the RPC is down or on another chain
  const bad = health.state === "down" || health.state === "mismatch";
  return (
    <span className={bad ? `net-dot state-${health.state}` : "sr-only"} title={`${label}: ${net.rpc}`}>
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** The underline slides to the hovered link and settles back under the current one. */
function useTabPill(nav: RefObject<HTMLElement>, active: string, deps: unknown[]) {
  useLayoutEffect(() => {
    const el = nav.current;
    if (!el) return;
    const pill = el.querySelector<HTMLElement>(".nav-line");
    if (!pill) return;
    const place = (a: HTMLElement | null, instant = false) => {
      if (!a) {
        pill.style.opacity = "0";
        return;
      }
      if (instant) pill.style.transition = "none";
      pill.style.opacity = "1";
      pill.style.transform = `translateX(${a.offsetLeft}px)`;
      pill.style.width = `${a.offsetWidth}px`;
      if (instant) requestAnimationFrame(() => (pill.style.transition = ""));
    };
    const current = () => el.querySelector<HTMLElement>('a[aria-current="page"]');
    place(current(), pill.style.opacity === "");
    const over = (e: Event) => {
      const a = (e.target as Element).closest("a");
      if (a && el.contains(a)) place(a as HTMLElement);
    };
    const out = () => place(current());
    el.addEventListener("pointerover", over);
    el.addEventListener("pointerleave", out);
    window.addEventListener("resize", out);
    return () => {
      el.removeEventListener("pointerover", over);
      el.removeEventListener("pointerleave", out);
      window.removeEventListener("resize", out);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, ...deps]);
}

/** On the long start page the bar steps aside while you read down, and returns when you scroll up. */
function useAutoHide(enabled: boolean) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (!enabled) {
      setHidden(false);
      return;
    }
    let last = window.scrollY;
    const on = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) < 6) return;
      setHidden(y > last && y > 640);
      last = y;
    };
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, [enabled]);
  return hidden;
}

function TopBar({ route }: { route: Route }) {
  const { net, setNetwork, address, connect, connecting, disconnect, issuerSelf, isAdmin, walletChain } = useApp();
  const pending = usePendingCount();
  const tabs = NAV.filter((t) => t.name !== "issuer" || !!issuerSelf);
  const nav = useRef<HTMLElement>(null);
  useTabPill(nav, route.name, [tabs.length, pending > 0]);
  const hidden = useAutoHide(route.name === "home");
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <header className={`topbar${hidden ? " is-hidden" : ""}${scrolled ? " is-scrolled" : ""}`} onFocusCapture={() => hidden && window.scrollBy(0, -1)}>
      <div className="topbar-inner">
        <a href="#/" className="wordmark" aria-label="ProofPass home" data-magnetic>
          <Logo size={30} />
          <span className="wordmark-text">ProofPass</span>
        </a>
        <nav className="nav" aria-label="Main" ref={nav}>
          <span className="nav-line" aria-hidden="true" />
          {tabs.map((t) => (
            <a key={t.href} href={t.href} aria-current={route.name === t.name ? "page" : undefined}>
              {t.label}
              {t.name === "inbox" && pending > 0 && (
                <sup className="count-sup" aria-label={`${pending} waiting`}>
                  {pending}
                </sup>
              )}
            </a>
          ))}
        </nav>
        <div className="topbar-right">
          {SANDBOX ? (
            <RolePicker />
          ) : (
            <span className="net-pick">
              <NetworkStatus />
              <Dropdown
                label="Network"
                value={net.id}
                align="right"
                options={Object.values(NETWORKS).flatMap((n) => (n ? [{ value: n.id, label: n.label }] : []))}
                onChange={(v) => setNetwork(v as NetworkId)}
              />
            </span>
          )}
          {address ? (
            <AccountMenu address={address} isAdmin={isAdmin} onDisconnect={disconnect} />
          ) : (
            <button className="btn primary btn-connect" onClick={connect} disabled={connecting} data-magnetic>
              <Roll text={connecting ? "Connecting…" : hasWallet() ? "Connect wallet" : "Connect"} />
            </button>
          )}
          <MobileMenu route={route} items={tabs} pending={pending} />
        </div>
      </div>
      {address && walletChain && walletChain !== net.chainId && (
        <p className="banner warn" role="alert">
          Your wallet is on {walletChain}. ProofPass is showing {net.label} ({net.chainId}); switch your wallet before signing.
        </p>
      )}
    </header>
  );
}

function AccountMenu({ address, isAdmin, onDisconnect }: { address: string; isAdmin: boolean; onDisconnect: () => void }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div className="menu-wrap" ref={ref}>
      <button className="account" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu">
        <IdentitySeal address={address} size={22} draw={false} />
        {isAdmin && <span className="role">Admin</span>}
        <span className="mono acct-long">{shortAddr(address)}</span>
        <span className="mono acct-short">{address.slice(0, 6)}…</span>
        <span className="caret" aria-hidden="true" />
      </button>
      {open && (
        <div className="menu" role="menu">
          <p className="menu-addr mono">{address}</p>
          <button
            role="menuitem"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(address);
                setCopied(true);
                setTimeout(() => setCopied(false), 1400);
              } catch {
                /* clipboard refused */
              }
            }}
          >
            {copied ? "Address copied" : "Copy address"}
          </button>
          <a role="menuitem" href="#/passport" onClick={() => setOpen(false)}>
            My passport
          </a>
          <a role="menuitem" href={`#/u/${address}`} onClick={() => setOpen(false)}>
            Public view
          </a>
          <button
            role="menuitem"
            className="menu-danger"
            onClick={() => {
              setOpen(false);
              onDisconnect();
            }}
          >
            Disconnect
          </button>
        </div>
      )}
    </div>
  );
}

function RolePicker() {
  const [role, setR] = useState<Role>(currentRole());
  // the tour switches roles too; follow it
  useEffect(() => onSandboxChange(() => setR(currentRole())), []);
  return (
    <Dropdown
      label="Act as"
      prefix="Act as"
      value={role}
      align="right"
      options={(Object.keys(ROLES) as Role[]).map((r) => ({ value: r, label: ROLES[r].label }))}
      onChange={(r) => {
        setR(r);
        setRole(r);
      }}
    />
  );
}

/** On the public site: the live app points to the sandbox, for visitors without a wallet. */
function LiveBanner() {
  const { net } = useApp();
  if (SANDBOX || !SANDBOX_URL) return null;
  return (
    <p className="banner sandbox live">
      <span className="banner-tag">Live</span>
      <span className="banner-long">Real data on {net.label}; every write is signed in your Adena wallet.</span>
      <span className="banner-short">Real data on {net.label}.</span>{" "}
      <a className="linkish" href={SANDBOX_URL}>
        No wallet? Try the sandbox
      </a>
    </p>
  );
}

function SandboxBanner() {
  const [armed, setArmed] = useState(false);
  if (!SANDBOX) return null;
  return (
    <p className="banner sandbox">
      <span className="banner-tag">Sandbox</span>
      <span className="banner-long">Simulated in your browser; nothing here is on-chain. Use “Act as” to switch between admin, issuer and holder.</span>
      <span className="banner-short">Nothing here is on-chain.</span>{" "}
      <button className="linkish banner-tour" onClick={openTourInvite}>
        Take the tour
      </button>{" "}
      {LIVE_URL && (
        <>
          <a className="linkish" href={LIVE_URL}>
            Open the live app
          </a>{" "}
        </>
      )}
      <button
        className="linkish"
        onClick={() => {
          if (!armed) {
            setArmed(true);
            window.setTimeout(() => setArmed(false), 4000);
            return;
          }
          resetSandbox();
          window.location.hash = "#/";
          window.location.reload();
        }}
      >
        {armed ? "Click again to clear all sandbox data" : "Start over"}
      </button>
    </p>
  );
}

function Toasts() {
  const { toasts } = useApp();
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast${t.action ? " has-act" : ""}`}>
          <Logo size={22} draw />
          <span>{t.msg}</span>
          {t.action && (
            <a href={t.action.href} className="toast-act">
              {t.action.label}
            </a>
          )}
          <span className="toast-timer" aria-hidden="true" />
        </div>
      ))}
    </div>
  );
}

function Footer() {
  const { net } = useApp();
  return (
    <footer className="foot">
      <div className="foot-grid">
        <p className="foot-lead" data-reveal="words">
          <Words text="Proof that checks itself." />
        </p>
        <nav className="foot-links" aria-label="Footer">
          <a href="#/passport">Passport</a>
          <a href="#/inbox">Inbox</a>
          <a href="#/verify">Verify</a>
          <a href="#/admin">Registry</a>
        </nav>
        <dl className="foot-meta">
          <div>
            <dt>Network</dt>
            <dd>{net.label}</dd>
          </div>
          <div>
            <dt>Contract</dt>
            <dd className="mono">{REALM}</dd>
          </div>
        </dl>
      </div>
      <FootMark />
      <div className="foot-base">
        <p className="foot-note">
          ProofPass runs on Gno.land mainnet and the Onyx testnet. It proves which address issued a credential; it doesn't verify identity or the truth of
          the underlying event.
        </p>
        <p className="foot-made">Made for the Gnome Tavern hackathon</p>
      </div>
    </footer>
  );
}

/**
 * The register's own mark, drawn from the contract path and its number of records, so it changes
 * every time a record is written. It rises from the footer's base line like a seal half pressed.
 */
function FootMark() {
  const { stats } = useApp();
  const n = stats?.attestations ?? 0;
  return (
    <div className="foot-mark" aria-hidden="true">
      <div className="fm-seal">
        <Seal
          inputs={{ kind: "register", issuer: REALM, record: n, holder: "anyone" }}
          tone="ink"
          size="100%"
          draw={false}
          rim
        />
      </div>
    </div>
  );
}

function HealthBanner() {
  const { health, net } = useApp();
  if (health.state === "down")
    return (
      <p className="banner bad" role="alert">
        {health.message} Reads are paused; anything you've typed stays here.
      </p>
    );
  if (health.state === "mismatch")
    return (
      <p className="banner bad" role="alert">
        The RPC at {net.rpc} reports chain “{health.got}”, not {net.chainId}. ProofPass won't read or sign until this matches.
      </p>
    );
  return null;
}

export default function App() {
  const route = useRoute();
  const { connectError, net } = useApp();
  const screenKey = route.name === "user" ? `u${route.address}` : route.name;
  useEffect(() => {
    document.title = pageTitle(route);
  }, [route]);
  // After a move to another screen, focus its heading, so a screen reader announces the new
  // page and Tab continues from the top of it rather than from the link left behind.
  const firstScreen = useRef(true);
  useEffect(() => {
    if (firstScreen.current) {
      firstScreen.current = false;
      return;
    }
    const t = window.setTimeout(() => {
      const h = document.querySelector<HTMLElement>("main h1");
      if (h) h.tabIndex = -1;
      (h ?? document.getElementById("main"))?.focus({ preventScroll: true });
    }, 80);
    return () => window.clearTimeout(t);
  }, [screenKey]);
  let screen: JSX.Element;
  switch (route.name) {
    case "home":
      screen = <Landing />;
      break;
    case "passport":
      screen = <MyPassport />;
      break;
    case "inbox":
      screen = <Inbox />;
      break;
    case "issuer":
      screen = <IssuerDesk />;
      break;
    case "verify":
      screen = <Verify params={route.params} />;
      break;
    case "admin":
      screen = <Admin />;
      break;
    case "user":
      screen = <PublicPassport address={route.address} />;
      break;
    case "record":
      screen = <RecordPage id={route.id} />;
      break;
    case "deploy":
      screen = Deploy ? (
        <Suspense fallback={null}>
          <Deploy />
        </Suspense>
      ) : (
        <></>
      );
      break;
    default:
      screen = (
        <section className="page">
          <PageHead title="Page not found" index="404">
            <p data-reveal="lines">
              Nothing lives at this address. <a href="#/">Go to the start page</a>
            </p>
          </PageHead>
        </section>
      );
  }
  return (
    <>
      <a
        href="#main"
        className="skip"
        onClick={(e) => {
          e.preventDefault();
          const m = document.getElementById("main");
          m?.focus();
          m?.scrollIntoView();
        }}
      >
        Skip to content
      </a>
      <TopBar route={route} />
      <SandboxBanner />
      <LiveBanner />
      <HealthBanner />
      {connectError && route.name === "home" && (
        <p className="banner warn" role="alert">
          {connectError}
        </p>
      )}
      <main id="main" tabIndex={-1} key={screenKey}>
        {screen}
      </main>
      <Footer />
      <div className="grain" aria-hidden="true" />
      <TxSheet />
      <Toasts />
      <Curtain />
      <StampMoment />
      <Preloader network={net.label} />
      <Magnetic />
      <Tour />
      <div className="sound-dock">
        <SoundToggle />
      </div>
    </>
  );
}
