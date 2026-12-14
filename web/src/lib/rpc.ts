// Minimal read client for gno.land JSON-RPC: abci_query (vm/qeval_json,
// vm/qrender), status and tx lookups. No backend, no caching layer.

import type { Network } from "./config";
import { sandboxRpc } from "./sandbox";

export class RpcError extends Error {
  kind: "network" | "chain" | "notfound";
  constructor(kind: RpcError["kind"], message: string) {
    super(message);
    this.kind = kind;
  }
}

let rpcId = 0;

async function rpc<T>(net: Network, method: string, params: Record<string, unknown>): Promise<T> {
  if (net.id === "sandbox") {
    try {
      return (await sandboxRpc(method, params)) as T;
    } catch (e) {
      throw new RpcError("notfound", (e as Error).message);
    }
  }
  let res: Response;
  try {
    res = await fetch(net.rpc, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
    });
  } catch {
    throw new RpcError("network", `Can't reach ${net.label} RPC (${net.rpc}). Check your connection or try again.`);
  }
  if (!res.ok) throw new RpcError("network", `${net.label} RPC answered HTTP ${res.status}.`);
  const body = await res.json();
  if (body.error) {
    const msg = String(body.error.data || body.error.message || "RPC error");
    if (/not found/i.test(msg)) throw new RpcError("notfound", msg);
    throw new RpcError("chain", msg);
  }
  return body.result as T;
}

const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const unb64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));

interface AbciResult {
  response: {
    ResponseBase: { Error: { value?: string } | null; Data: string | null; Log?: string };
  };
}

async function abciQuery(net: Network, path: string, data: string): Promise<string> {
  const r = await rpc<AbciResult>(net, "abci_query", { path, data: b64(data) });
  const base = r.response.ResponseBase;
  if (base.Error) {
    const msg = base.Error.value || base.Log || "query failed";
    if (/not declared|package not found|invalid package path|no such|not found/i.test(msg)) {
      throw new RpcError("notfound", msg);
    }
    throw new RpcError("chain", msg);
  }
  return base.Data ? unb64(base.Data) : "";
}

export interface PkgMeta {
  path: string;
  status: "absent" | "inert" | "live";
  creator?: string;
  reason?: string; // why a parked package isn't live yet
  pending?: boolean;
}

/** Where a package stands: not there, parked until an approver enables it ("inert"), or live. */
export async function pkgMeta(net: Network, path: string): Promise<PkgMeta> {
  return JSON.parse(await abciQuery(net, "vm/qpkgmeta_json", path)) as PkgMeta;
}

/** An account's GNOT balance in ugnot (0 for an account the chain has never seen). */
export async function balance(net: Network, address: string): Promise<number> {
  const raw = await abciQuery(net, `bank/balances/${address}`, "");
  const coins = raw ? (JSON.parse(raw) as string) : "";
  return Number(/(\d+)ugnot/.exec(coins)?.[1] ?? 0);
}

/** Evaluate an exported read-only expression that returns a string, e.g. `StatsJSON()`. */
export async function evalString(net: Network, realm: string, expr: string): Promise<string> {
  const raw = await abciQuery(net, "vm/qeval_json", `${realm}.${expr}`);
  const parsed = JSON.parse(raw) as { results?: { V?: { value?: string } }[] };
  const v = parsed.results?.[0]?.V?.value;
  if (typeof v !== "string") throw new RpcError("chain", "Unexpected query result shape.");
  return v;
}

/** Evaluate an expression whose string result is itself JSON. */
export async function evalJSON<T>(net: Network, realm: string, expr: string): Promise<T> {
  return JSON.parse(await evalString(net, realm, expr)) as T;
}

export async function render(net: Network, realm: string, path: string): Promise<string> {
  return abciQuery(net, "vm/qrender", `${realm}:${path}`);
}

export async function chainId(net: Network): Promise<string> {
  const r = await rpc<{ node_info: { network: string } }>(net, "status", {});
  return r.node_info.network;
}

export interface TxLookup {
  height: string;
  tx_result: { ResponseBase: { Error: { value?: string } | null; Log?: string } };
}

/** Find a committed tx by its hash (hex or base64); null while it is not yet indexed. */
/** The RPC's `tx` method takes the hash as base64. Adena returns it as hex (gnokey prints base64),
 *  and a 64-character hex string is also valid base64, so it would decode to the wrong bytes. */
export function txHashParam(hash: string): string {
  const hex = hash.trim().replace(/^0x/i, "");
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) return hash.trim();
  let bin = "";
  for (let i = 0; i < 64; i += 2) bin += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
  return btoa(bin);
}

export async function lookupTx(net: Network, hash: string): Promise<TxLookup | null> {
  try {
    return await rpc<TxLookup>(net, "tx", { hash: net.id === "sandbox" ? hash : txHashParam(hash) });
  } catch (e) {
    if (e instanceof RpcError && e.kind !== "network") return null;
    throw e;
  }
}

/** Quote a Go string literal for qeval expressions. */
export const q = (s: string) => JSON.stringify(s);
