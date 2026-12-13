// Dev-only setup page (#/deploy, `npm run dev` only, never in a published build): deploys the two
// realms from this checkout through the connected Adena account, watches each until an approver
// enables it (Onyx and mainnet park new packages as "inert" until then), and sets the demo realm's
// policy. Every write is signed in the deployer's wallet; Adena simulates it to estimate the
// fee before showing its approval screen.
//
// The realms go under the signer's own address namespace (gno.land/r/<g1…>/…), the one namespace an
// address may publish to without registering a name. The page moves the checkout's sources there
// before sending; scripts/set-namespace.sh then makes the repo and the app read the same paths.
// On mainnet a package can be sent only once the same path is live on Onyx: the hackathon pays
// mainnet GNOT to the key that deployed on testnet, and judges read the mainnet copy.

import { useCallback, useEffect, useMemo, useState } from "react";
import { Addr, ErrorNote, Field, PageHead } from "../components/ui";
import { api } from "../lib/api";
import { NAMESPACE, networkById, type Network } from "../lib/config";
import { balance, pkgMeta, type PkgMeta } from "../lib/rpc";
import { WalletError, deployPackage, type PackageSpec } from "../lib/wallet";
import { useApp, useLoad } from "../state";

const RAW_REALM = import.meta.glob(["../../../contracts/proofpass/*.gno", "../../../contracts/proofpass/gnomod.toml", "!**/*_test.gno"], {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
const RAW_DEMO = import.meta.glob(
  ["../../../demo-verifier/proofpass_demo/*.gno", "../../../demo-verifier/proofpass_demo/gnomod.toml", "!**/*_test.gno"],
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>;

function spec(raw: Record<string, string>): PackageSpec {
  const files = Object.entries(raw)
    .map(([p, body]) => ({ name: p.split("/").pop() ?? p, body }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const mod = files.find((f) => f.name === "gnomod.toml")?.body ?? "";
  const path = /^module\s*=\s*"([^"]+)"/m.exec(mod)?.[1] ?? "";
  const src = files.find((f) => f.name.endsWith(".gno"))?.body ?? "";
  const name = /^package\s+(\w+)/m.exec(src)?.[1] ?? "";
  return { name, path, files };
}

const SOURCES = [
  { key: "realm", label: "ProofPass registry", spec: spec(RAW_REALM) },
  { key: "demo", label: "Demo verifier", spec: spec(RAW_DEMO) },
] as const;

/** The namespace this checkout's realms are written for, e.g. "ppass" or a g1 address. */
const SOURCE_NS = /^gno\.land\/r\/([^/]+)\//.exec(SOURCES[0].spec.path)?.[1] ?? "";

/** The same package under another namespace: its module path and the demo's import move with it. */
function inNamespace(pkg: PackageSpec, ns: string): PackageSpec {
  if (!SOURCE_NS || ns === SOURCE_NS) return pkg;
  const from = `gno.land/r/${SOURCE_NS}/`;
  const to = `gno.land/r/${ns}/`;
  return { ...pkg, path: pkg.path.replace(from, to), files: pkg.files.map((f) => ({ ...f, body: f.body.split(from).join(to) })) };
}

const isAddr = (s: string) => /^g1[a-z0-9]{38}$/.test(s);
const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`;
const gnot = (ugnot: number) => `${(ugnot / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2 })} GNOT`;
const gnotRange = (lo: number, hi: number) => `${(lo / 1e6).toFixed(1)}–${(hi / 1e6).toFixed(1)} GNOT`;

// Storage costs 100 ugnot a byte (vm param storage_price on Onyx and mainnet, checked Dec 13, 2026).
// Code-only realms on mainnet hold 1–6× their source size, so this is a range, not a quote.
const STORAGE_PRICE = 100;
const depositRange = (bytes: number) => [bytes * STORAGE_PRICE, bytes * 6 * STORAGE_PRICE] as const;

type Metas = Record<string, PkgMeta | null>;

async function readAll(net: Network, pkgs: { key: string; spec: PackageSpec }[]): Promise<Metas> {
  const out: Metas = {};
  for (const p of pkgs) {
    try {
      out[p.key] = await pkgMeta(net, p.spec.path);
    } catch {
      out[p.key] = null;
    }
  }
  return out;
}

function statusText(m: PkgMeta | null | undefined): string {
  if (m === undefined) return "Checking…";
  if (m === null) return "Can't read the status.";
  if (m.status === "absent") return "Not deployed";
  if (m.status === "inert") return `Parked: ${m.reason ?? "waiting for an approver"}`;
  return "Live";
}

export default function Deploy() {
  const { net, address, connect, connecting } = useApp();
  const onMainnet = !net.testnet;
  const onyx = networkById("onyx");

  // Where the realms go: the signer's address. Before a wallet is connected, the checkout's own
  // namespace if it is already an address.
  const ns = address ?? (isAddr(NAMESPACE) ? NAMESPACE : "");
  const pkgs = useMemo(() => SOURCES.map((s) => ({ ...s, spec: ns ? inNamespace(s.spec, ns) : s.spec })), [ns]);

  const [meta, setMeta] = useState<Metas>({});
  const [onyxMeta, setOnyxMeta] = useState<Metas>({});
  const [funds, setFunds] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [sent, setSent] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setMeta(await readAll(net, pkgs));
    if (onMainnet) setOnyxMeta(await readAll(onyx, pkgs));
    if (address) {
      try {
        setFunds(await balance(net, address));
      } catch {
        setFunds(null);
      }
    }
  }, [net, pkgs, onMainnet, onyx, address]);

  useEffect(() => {
    setMeta({});
    setOnyxMeta({});
    setFunds(null);
    setError(null);
    refresh();
    const t = window.setInterval(refresh, 6000);
    return () => window.clearInterval(t);
  }, [refresh]);

  // Once the checkout is pinned to an address (set-namespace.sh), only that key may deploy: the same
  // key on Onyx and on mainnet.
  const wrongKey = !!address && isAddr(NAMESPACE) && address !== NAMESPACE;
  const unsynced = !!ns && SOURCE_NS !== ns;

  async function deploy(key: string, pkg: PackageSpec) {
    if (!address) return;
    setBusy(key);
    setError(null);
    try {
      const hash = await deployPackage(net, address, pkg);
      setSent((s) => ({ ...s, [key]: hash }));
      await refresh();
    } catch (e) {
      setError(e instanceof WalletError ? e.message : (e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="page deploy">
      <PageHead title="Deploy" index="Dev / Setup">
        <p>
          Deploys the two realms from this checkout to {net.label} ({net.chainId}) under the connected wallet's address, then sets which
          issuer the demo realm trusts. Each step is a transaction you approve in Adena, which estimates its fee first. Pick the network in
          the top bar. This page exists only in <code>npm run dev</code>.
        </p>
      </PageHead>

      {onMainnet && (
        <div className="deploy-warn">
          <strong>Mainnet: real GNOT.</strong> The storage deposit is locked from this account, and a mainnet path is permanent. A package
          can be sent here only after the same path is live on Onyx, from the same key.
        </div>
      )}

      <dl className="facts deploy-facts">
        <div>
          <dt>Network</dt>
          <dd>
            {net.label} · <span className="mono">{net.chainId}</span> · <span className="mono">{net.rpc}</span>
          </dd>
        </div>
        <div>
          <dt>Signer</dt>
          <dd>
            {address ? (
              <>
                <Addr a={address} /> · {funds === null ? "balance …" : gnot(funds)}
                {wrongKey && (
                  <span className="deploy-bad">
                    {" "}
                    is not the key this checkout is pinned to (<span className="mono">{NAMESPACE}</span>): switch Adena to that account.
                  </span>
                )}
              </>
            ) : (
              <button className="btn small primary" onClick={connect} disabled={connecting}>
                {connecting ? "Connecting…" : "Connect wallet"}
              </button>
            )}
          </dd>
        </div>
        <div>
          <dt>Namespace</dt>
          <dd>
            {ns ? <span className="mono">gno.land/r/{ns}/</span> : <span className="dim">Connect the wallet: the realms go under its address.</span>}
            {unsynced && (
              <span className="dim">
                {" "}
                The checkout is written for <span className="mono">gno.land/r/{SOURCE_NS}/</span>; this page moves both realms under your address
                before sending. After the first deploy run <code>scripts/set-namespace.sh {ns}</code> and restart <code>npm run dev</code>, so the
                app and the repo read these paths.
              </span>
            )}
          </dd>
        </div>
      </dl>

      {error && <ErrorNote message={error} />}

      <ol className="deploy-steps">
        {pkgs.map((p, i) => {
          const m = meta[p.key];
          const prevLive = i === 0 || meta[pkgs[i - 1].key]?.status === "live";
          const onyxLive = !onMainnet || onyxMeta[p.key]?.status === "live";
          const bytes = p.spec.files.reduce((n, f) => n + f.body.length, 0);
          const [lo, hi] = depositRange(bytes);
          const short = funds !== null && funds < lo;
          const can = !!address && !wrongKey && prevLive && onyxLive && m?.status === "absent" && !busy;
          return (
            <li key={p.key} className="deploy-step">
              <h2>
                {i + 1}. {p.label}
              </h2>
              <dl className="facts">
                <div>
                  <dt>Path</dt>
                  <dd className="mono">{p.spec.path}</dd>
                </div>
                <div>
                  <dt>Files</dt>
                  <dd className="mono">
                    {p.spec.files.map((f) => f.name).join(", ")} ({kb(bytes)}, no tests)
                  </dd>
                </div>
                <div>
                  <dt>Deposit</dt>
                  <dd>
                    about {gnotRange(lo, hi)}, an estimate. Locked when the package is enabled: keep it on the account until then.
                  </dd>
                </div>
                {onMainnet && (
                  <div>
                    <dt>On Onyx</dt>
                    <dd>{statusText(onyxMeta[p.key])}</dd>
                  </div>
                )}
                <div>
                  <dt>On {onMainnet ? "mainnet" : "chain"}</dt>
                  <dd>{statusText(m)}</dd>
                </div>
                {sent[p.key] && (
                  <div>
                    <dt>Transaction</dt>
                    <dd className="mono">{sent[p.key]}</dd>
                  </div>
                )}
              </dl>
              {m?.status === "absent" && short && funds !== null && (
                <p className="deploy-bad">This account has {gnot(funds)}, less than the lowest estimate.</p>
              )}
              {m?.status === "absent" && !onyxLive && <p className="dim">Waits until this path is live on Onyx.</p>}
              {m?.status === "absent" && !prevLive && <p className="dim">Waits until step {i} is live: it imports that realm.</p>}
              {m?.status === "absent" && (
                <button className="btn primary" disabled={!can} onClick={() => deploy(p.key, p.spec)}>
                  {busy === p.key ? "Waiting for the wallet…" : `Deploy ${p.spec.name}${onMainnet ? " to mainnet" : ""}`}
                </button>
              )}
            </li>
          );
        })}
        <PolicyStep live={meta.demo?.status === "live"} synced={!!address && NAMESPACE === address} demoPath={pkgs[1].spec.path} />
      </ol>
    </section>
  );
}

function PolicyStep({ live, synced, demoPath }: { live: boolean; synced: boolean; demoPath: string }) {
  const { net, address, startTx } = useApp();
  // api.demoPolicy reads the app's DEMO_REALM, which is demoPath once the namespace is synced.
  const policy = useLoad(() => (live && synced ? api.demoPolicy(net) : Promise.resolve(null)), [net, live, synced]);
  const [issuer, setIssuer] = useState("");
  const [kind, setKind] = useState("hackathon.builder");
  const owner = policy.data?.owner;
  const ok = /^g1[a-z0-9]{38}$/.test(issuer.trim()) && kind.trim().length > 0;
  return (
    <li className="deploy-step">
      <h2>3. Demo realm policy</h2>
      {!live ? (
        <p className="dim">After step 2 is live.</p>
      ) : !synced ? (
        <p className="deploy-bad">
          Run <code>scripts/set-namespace.sh {address ?? "<your g1 address>"}</code> and restart <code>npm run dev</code> first: the app has to
          read the deployed paths.
        </p>
      ) : (
        <>
          <dl className="facts">
            <div>
              <dt>Trusts now</dt>
              <dd>
                {policy.data?.issuer ? (
                  <>
                    <Addr a={policy.data.issuer} /> for <span className="mono">{policy.data.kind}</span>
                  </>
                ) : (
                  "No issuer yet"
                )}
              </dd>
            </div>
            <div>
              <dt>Owner</dt>
              <dd>{owner ? <Addr a={owner} /> : "…"}</dd>
            </div>
          </dl>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!ok || !address) return;
              startTx({
                title: "Set demo policy",
                summary: "The demo realm will let holders of this kind of credential, from this issuer, sign its guestbook.",
                verb: "Policy set",
                call: { pkgPath: demoPath, func: "SetPolicy", args: [issuer.trim(), kind.trim()] },
                details: [
                  ["Trusted issuer", issuer.trim()],
                  ["Kind", kind.trim()],
                ],
              });
            }}
          >
            <Field label="Trusted issuer address">
              <input value={issuer} onChange={(e) => setIssuer(e.target.value)} placeholder="g1…" spellCheck={false} />
            </Field>
            <Field label="Credential kind">
              <input value={kind} onChange={(e) => setKind(e.target.value)} spellCheck={false} />
            </Field>
            <div className="form-actions">
              <button className="btn primary" disabled={!ok || !address || (!!owner && owner !== address)}>
                Set policy
              </button>
            </div>
          </form>
        </>
      )}
    </li>
  );
}
