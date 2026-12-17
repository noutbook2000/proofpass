// Network and realm configuration. The realm path is the only on-chain source
// of truth; this app never decides permissions itself.

import { SANDBOX } from "./sandbox";

export type NetworkId = "onyx" | "mainnet" | "local" | "sandbox";

export interface Network {
  id: NetworkId;
  label: string;
  chainId: string;
  rpc: string; // JSON-RPC over HTTPS (CORS-enabled on gno.land nodes)
  gnoweb: string; // native Render view
  testnet: boolean;
}

const ALL: Record<NetworkId, Network> = {
  sandbox: {
    id: "sandbox",
    label: "Sandbox",
    chainId: "sandbox",
    rpc: "sandbox://in-browser",
    gnoweb: "",
    testnet: true,
  },
  onyx: {
    id: "onyx",
    label: "Onyx testnet",
    chainId: "onyx-1",
    rpc: "https://rpc.onyx.testnets.gno.land:443",
    gnoweb: "https://onyx.testnets.gno.land",
    testnet: true,
  },
  mainnet: {
    id: "mainnet",
    label: "Gno.land mainnet",
    chainId: "gnoland-1",
    rpc: "https://rpc.gno.land:443",
    gnoweb: "https://gno.land",
    testnet: false,
  },
  local: {
    id: "local",
    label: "Local gnodev",
    chainId: "dev",
    rpc: "http://127.0.0.1:26657",
    gnoweb: "http://127.0.0.1:8888",
    testnet: true,
  },
};

const env = import.meta.env as Record<string, string | undefined>;

/** The public site (`npm run build:hosted`): the live app at the root, the sandbox in sandbox/.
 *  Each half links to the other; a local or single-file build has neither link. */
export const HOSTED = env.VITE_PP_HOSTED === "1";
export const SANDBOX_URL = (env.VITE_PP_SANDBOX_URL || "").trim();
export const LIVE_URL = (env.VITE_PP_LIVE_URL || "").trim();

/** Networks offered in the picker: the sandbox build offers only the simulation, and the public
 *  site leaves out the local dev chain, which a visitor doesn't have. */
export const NETWORKS: Partial<Record<NetworkId, Network>> = SANDBOX
  ? { sandbox: ALL.sandbox }
  : HOSTED
    ? { mainnet: ALL.mainnet, onyx: ALL.onyx }
    : { onyx: ALL.onyx, mainnet: ALL.mainnet, local: ALL.local };
export const networkById = (id: NetworkId): Network => NETWORKS[id] ?? (HOSTED ? ALL.mainnet : ALL.onyx);

export const NAMESPACE = (env.VITE_PP_NAMESPACE || "ppass").trim();
export const REALM = `gno.land/r/${NAMESPACE}/proofpass`;
export const DEMO_REALM = `gno.land/r/${NAMESPACE}/proofpass_demo`;

const STORAGE_KEY = "proofpass.network";

export function initialNetwork(): NetworkId {
  if (SANDBOX) return "sandbox";
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && saved in NETWORKS && saved !== "sandbox") return saved as NetworkId;
  } catch {
    /* storage unavailable */
  }
  const d = env.VITE_PP_DEFAULT_NETWORK;
  return d === "local" || d === "mainnet" ? d : "onyx";
}

export function saveNetwork(id: NetworkId) {
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    /* storage unavailable */
  }
}

/** gnoweb URL for a realm path + Render path, e.g. ("u/g1...") */
export function gnowebUrl(net: Network, realm: string, renderPath = ""): string {
  const p = realm.replace(/^gno\.land/, "");
  return `${net.gnoweb}${p}${renderPath ? ":" + renderPath : ""}`;
}
