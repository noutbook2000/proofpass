// Adena (window.adena) integration. The wallet signs and broadcasts; this app
// then confirms the transaction against the RPC before reporting success.

import type { Network } from "./config";

interface AdenaResponse<T = unknown> {
  status: "success" | "failure";
  code: number;
  type: string;
  message: string;
  data: T;
}

interface AdenaAccount {
  address: string;
  chainId: string;
  status: string;
}

interface CommitResult {
  hash?: string;
  height?: string;
  check_tx?: { ResponseBase?: { Error?: unknown; Log?: string } };
  deliver_tx?: { ResponseBase?: { Error?: unknown; Log?: string } };
}

export interface AdenaApi {
  AddEstablish(name: string): Promise<AdenaResponse>;
  GetAccount(): Promise<AdenaResponse<AdenaAccount>>;
  AddNetwork(p: { chainId: string; chainName: string; rpcUrl: string }): Promise<AdenaResponse>;
  SwitchNetwork(chainId: string): Promise<AdenaResponse>;
  DoContract(p: {
    messages: { type: "/vm.m_call" | "/vm.m_addpkg"; value: Record<string, unknown> }[];
    memo?: string;
  }): Promise<AdenaResponse<CommitResult>>;
  On?(event: "changedAccount" | "changedNetwork", cb: (v: string) => void): boolean;
}

declare global {
  interface Window {
    adena?: AdenaApi;
  }
}

export class WalletError extends Error {
  kind: "missing" | "rejected" | "network" | "locked" | "failed";
  constructor(kind: WalletError["kind"], message: string) {
    super(message);
    this.kind = kind;
  }
}

// The sandbox build brings its own stand-in wallet and must never reach a real one: a visitor
// with the Adena extension installed would otherwise be asked to unlock their real wallet (the
// extension puts itself on window.adena after the page has loaded, over anything set there).
// So a sandbox build never reads window.adena at all, only the stand-in it registered.
const SANDBOX_BUILD = (import.meta.env as Record<string, string | undefined>).VITE_PP_SANDBOX === "1";
let standIn: AdenaApi | null = null;

/** Registers the wallet a sandbox build signs with (lib/sandbox.ts). */
export function setWalletStandIn(w: AdenaApi) {
  standIn = w;
}

function provider(): AdenaApi | undefined {
  if (standIn) return standIn;
  if (SANDBOX_BUILD || typeof window === "undefined") return undefined;
  return window.adena;
}

export const hasWallet = () => !!provider();

function adena(): AdenaApi {
  const w = provider();
  if (!w) {
    throw new WalletError("missing", "No Gno wallet found. Install the Adena extension, or sign with gnokey instead.");
  }
  return w;
}

function failure(r: AdenaResponse): WalletError {
  const t = r.type || "";
  if (t === "TRANSACTION_REJECTED" || t === "CONNECTION_REJECTED" || /reject/i.test(t)) {
    return new WalletError("rejected", "You declined the request in your wallet. Nothing was sent.");
  }
  if (t === "WALLET_LOCKED" || t === "NOT_CONNECTED") {
    return new WalletError("locked", "Your wallet is locked or not connected to this site. Unlock it and connect again.");
  }
  if (t === "UNADDED_NETWORK" || t === "UNSUPPORTED_NETWORK") {
    return new WalletError("network", "Your wallet doesn't have this network yet.");
  }
  return new WalletError("failed", r.message || t || "The wallet reported an error.");
}

/** Connect, make sure the wallet is on `net`, and return the account address. */
export async function connect(net: Network): Promise<{ address: string; chainId: string }> {
  const a = adena();
  const est = await a.AddEstablish("ProofPass");
  if (est.status === "failure" && est.type !== "ALREADY_CONNECTED") throw failure(est);
  await ensureNetwork(net);
  return account();
}

export async function account(): Promise<{ address: string; chainId: string }> {
  const r = await adena().GetAccount();
  if (r.status === "failure") throw failure(r);
  return { address: r.data.address, chainId: r.data.chainId };
}

export async function ensureNetwork(net: Network): Promise<void> {
  const a = adena();
  const acc = await a.GetAccount();
  if (acc.status === "success" && acc.data.chainId === net.chainId) return;
  let sw = await a.SwitchNetwork(net.chainId);
  if (sw.status === "failure" && sw.type === "UNADDED_NETWORK") {
    const add = await a.AddNetwork({ chainId: net.chainId, chainName: net.label, rpcUrl: net.rpc });
    if (add.status === "failure") throw failure(add);
    sw = await a.SwitchNetwork(net.chainId);
  }
  if (sw.status === "failure" && sw.type !== "REDUNDANT_CHANGE_REQUEST") {
    throw new WalletError("network", `Switch your wallet to ${net.label} (${net.chainId}) and try again.`);
  }
}

export function onWalletChange(cb: () => void) {
  const w = provider();
  if (!w?.On) return;
  w.On("changedAccount", cb);
  w.On("changedNetwork", cb);
}

export interface CallSpec {
  pkgPath: string;
  func: string;
  args: string[];
}

/** Ask the wallet to sign and broadcast a realm call. Returns the tx hash. */
export async function signCall(net: Network, caller: string, call: CallSpec): Promise<string> {
  return send(net, caller, {
    type: "/vm.m_call",
    value: { caller, send: "", pkg_path: call.pkgPath, func: call.func, args: call.args },
  });
}

export interface PackageSpec {
  name: string; // the Go package name, e.g. "proofpass"
  path: string; // e.g. "gno.land/r/g1…/proofpass"
  files: { name: string; body: string }[];
}

/**
 * Ask the wallet to deploy a package (MsgAddPackage). Sends no coins with it: on a chain with the
 * "inert" submission policy (Onyx) a package that carries a payment is refused, since its init()
 * runs later, when an approver enables it. Field names follow gno v1.8 (send, max_deposit; an empty
 * max_deposit means the chain's default cap). Returns the tx hash; the package may still be parked.
 */
export async function deployPackage(net: Network, creator: string, pkg: PackageSpec): Promise<string> {
  return send(net, creator, {
    type: "/vm.m_addpkg",
    value: { creator, send: "", max_deposit: "", package: { name: pkg.name, path: pkg.path, files: pkg.files } },
  });
}

async function send(net: Network, signer: string, message: { type: "/vm.m_call" | "/vm.m_addpkg"; value: Record<string, unknown> }): Promise<string> {
  await ensureNetwork(net);
  const acc = await account();
  if (acc.chainId !== net.chainId) {
    throw new WalletError("network", `Your wallet is on ${acc.chainId}. Switch it to ${net.chainId}.`);
  }
  if (acc.address !== signer) {
    throw new WalletError("failed", "The wallet account changed. Reconnect and review the action again.");
  }
  const r = await adena().DoContract({ messages: [message], memo: "" });
  if (r.status === "failure") throw failure(r);
  const deliverErr = r.data?.deliver_tx?.ResponseBase?.Error || r.data?.check_tx?.ResponseBase?.Error;
  if (deliverErr) {
    throw new WalletError("failed", extractRealmError(r.data?.deliver_tx?.ResponseBase?.Log || r.data?.check_tx?.ResponseBase?.Log || r.message));
  }
  if (!r.data?.hash) throw new WalletError("failed", "The wallet did not return a transaction hash.");
  return r.data.hash;
}

/** Pull the realm's panic message (e.g. "proofpass: ...") out of a chain log. */
export function extractRealmError(log: string | undefined): string {
  if (!log) return "The transaction failed on-chain.";
  const m = log.match(/proofpass(?:_demo)?: [^"\\\n]+/);
  return m ? m[0] : log.slice(0, 240);
}

/** gnokey fallback command for the same call (for the CLI path / demo). */
export function gnokeyCommand(net: Network, call: CallSpec, key = "<your-key>"): string {
  const esc = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
  const args = call.args.map((a) => ` \\\n  -args ${esc(a)}`).join("");
  const remote = net.rpc.replace(/^https?:\/\//, "");
  return (
    `gnokey maketx call \\\n  -pkgpath ${esc(call.pkgPath)} \\\n  -func ${call.func}${args} \\\n` +
    `  -gas-fee 5000000ugnot -gas-wanted 50000000 \\\n  -chainid ${net.chainId} \\\n  -remote ${remote} \\\n  ${key}`
  );
}
