import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, type Issuer, type Profile, type Stats } from "./lib/api";
import { initialNetwork, networkById, saveNetwork, type Network, type NetworkId } from "./lib/config";
import { RpcError, chainId as fetchChainId } from "./lib/rpc";
import { WalletError, account as walletAccount, connect as walletConnect, hasWallet, onWalletChange, type CallSpec } from "./lib/wallet";

export type RpcHealth = { state: "checking" } | { state: "ok" } | { state: "down"; message: string } | { state: "mismatch"; got: string };

interface Ctx {
  net: Network;
  setNetwork: (id: NetworkId) => void;
  health: RpcHealth;
  stats: Stats | null;
  address: string | null;
  walletChain: string | null;
  connecting: boolean;
  connectError: string | null;
  connect: () => Promise<void>;
  disconnect: () => void;
  profile: Profile | null | undefined; // undefined = loading
  issuerSelf: Issuer | null;
  isAdmin: boolean;
  version: number; // bump to refetch everything after a confirmed tx
  refresh: () => void;
  startTx: (req: TxRequest) => void;
  tx: TxRequest | null;
  closeTx: () => void;
  toast: (msg: string, action?: { label: string; href: string }) => void;
  toasts: Toast[];
}

export interface TxRequest {
  title: string; // the same words as the button that opened it, e.g. "Stamp into passport"
  summary: string; // one plain sentence: what happens if you sign
  verb: string; // the result, e.g. "Stamped into your passport"
  call: CallSpec;
  details: [string, string][];
  preview?: ReactNode; // a stamp or seal showing the thing being signed
  next?: { label: string; href: string }; // where to look at the result afterwards
  danger?: boolean; // irreversible actions get a rose confirm button
  onConfirmed?: () => void;
}

export interface Toast {
  id: number;
  msg: string;
  action?: { label: string; href: string };
}

const AppCtx = createContext<Ctx | null>(null);

/** Remembers which stamp was just inked, so the passport can play its impression once. */
export const freshStamp = {
  set(id: number) {
    try {
      window.sessionStorage.setItem("proofpass.fresh", String(id));
    } catch {
      /* storage unavailable */
    }
  },
  take(): number | null {
    try {
      const v = window.sessionStorage.getItem("proofpass.fresh");
      window.sessionStorage.removeItem("proofpass.fresh");
      return v ? Number(v) : null;
    } catch {
      return null;
    }
  },
};

const SESSION_KEY = "proofpass.connected";
function remember(on: boolean) {
  try {
    if (on) window.localStorage.setItem(SESSION_KEY, "1");
    else window.localStorage.removeItem(SESSION_KEY);
  } catch {
    /* storage unavailable */
  }
}
function remembered(): boolean {
  try {
    return window.localStorage.getItem(SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp outside provider");
  return c;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [netId, setNetId] = useState<NetworkId>(initialNetwork());
  const net = networkById(netId);
  const [health, setHealth] = useState<RpcHealth>({ state: "checking" });
  const [stats, setStats] = useState<Stats | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [walletChain, setWalletChain] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [issuerSelf, setIssuerSelf] = useState<Issuer | null>(null);
  const [version, setVersion] = useState(0);
  const [tx, setTx] = useState<TxRequest | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  const toast = useCallback((msg: string, action?: { label: string; href: string }) => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-2), { id, msg, action }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), action ? 7000 : 4200);
  }, []);

  // A toast that points somewhere has done its job once you've navigated.
  useEffect(() => {
    const clear = () => setToasts((t) => t.filter((x) => !x.action));
    window.addEventListener("hashchange", clear);
    return () => window.removeEventListener("hashchange", clear);
  }, []);

  const setNetwork = useCallback((id: NetworkId) => {
    saveNetwork(id);
    setNetId(id);
    setStats(null);
  }, []);

  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  // RPC health + chain id check + registry stats. A refresh after a transaction re-reads quietly:
  // only a new network goes back to "checking", so the screens don't blank out (and the page
  // doesn't shrink and lose its scroll position) on every write.
  const healthNet = useRef<string | null>(null);
  useEffect(() => {
    let live = true;
    if (healthNet.current !== net.id) {
      healthNet.current = net.id;
      setHealth({ state: "checking" });
    }
    (async () => {
      try {
        const got = await fetchChainId(net);
        if (!live) return;
        if (got !== net.chainId) {
          setHealth({ state: "mismatch", got });
          return;
        }
        setHealth({ state: "ok" });
        try {
          const s = await api.stats(net);
          if (live) setStats(s);
        } catch (e) {
          if (!live) return;
          setStats(null);
          if (e instanceof RpcError && e.kind === "notfound") {
            setHealth({ state: "down", message: `ProofPass isn't deployed at this realm path on ${net.label} yet.` });
          } else {
            setHealth({ state: "down", message: (e as Error).message });
          }
        }
      } catch (e) {
        if (live) setHealth({ state: "down", message: (e as Error).message });
      }
    })();
    return () => {
      live = false;
    };
  }, [net, version]);

  // The connected account's profile / issuer entry, tagged with the account and network they
  // were read for. A refresh re-reads them quietly (the old ones stay meanwhile); for another
  // account or network they count as loading (undefined) from the very first render, so no
  // screen ever draws the new account with the old one's facts.
  const who = address ? `${net.id}|${address}` : "";
  const [readFor, setReadFor] = useState("");
  useEffect(() => {
    let live = true;
    if (!address || health.state !== "ok") {
      setProfile(address ? undefined : null);
      setIssuerSelf(null);
      setReadFor("");
      return;
    }
    Promise.all([api.profile(net, address), api.issuer(net, address)])
      .then(([p, i]) => {
        if (!live) return;
        setProfile(p);
        setIssuerSelf(i);
        setReadFor(who);
      })
      .catch(() => {
        if (!live) return;
        setProfile(null);
        setIssuerSelf(null);
        setReadFor(who);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, net, version, health.state]);
  const current = !!who && readFor === who;

  const connect = useCallback(async () => {
    setConnecting(true);
    setConnectError(null);
    try {
      const a = await walletConnect(net);
      setAddress(a.address);
      setWalletChain(a.chainId);
      remember(true);
    } catch (e) {
      setConnectError(e instanceof WalletError || e instanceof Error ? e.message : String(e));
    } finally {
      setConnecting(false);
    }
  }, [net]);

  const disconnect = useCallback(() => {
    setAddress(null);
    setWalletChain(null);
    remember(false);
  }, []);

  // Restore a previous session silently: the site is already established in
  // the wallet, so GetAccount needs no prompt.
  useEffect(() => {
    if (!hasWallet() || !remembered()) return;
    walletAccount()
      .then((a) => {
        setAddress(a.address);
        setWalletChain(a.chainId);
      })
      .catch(() => remember(false));
  }, []);

  useEffect(() => {
    if (!hasWallet()) return;
    onWalletChange(async () => {
      try {
        const a = await walletAccount();
        setAddress((cur) => (cur ? a.address : cur));
        setWalletChain(a.chainId);
      } catch {
        setAddress(null);
      }
    });
  }, []);

  const value = useMemo<Ctx>(
    () => ({
      net,
      setNetwork,
      health,
      stats,
      address,
      walletChain,
      connecting,
      connectError,
      connect,
      disconnect,
      profile: !address ? null : current ? profile : undefined,
      issuerSelf: current ? issuerSelf : null,
      isAdmin: !!address && !!stats && stats.admin === address,
      version,
      refresh,
      startTx: setTx,
      tx,
      closeTx: () => setTx(null),
      toast,
      toasts,
    }),
    [net, setNetwork, health, stats, address, walletChain, connecting, connectError, connect, disconnect, profile, issuerSelf, current, version, refresh, tx, toast, toasts],
  );

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

/** Simple async loader bound to network + refresh version. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]): { data: T | undefined; error: string | null; loading: boolean } {
  const { version } = useApp();
  const [state, setState] = useState<{ data: T | undefined; error: string | null; loading: boolean }>({
    data: undefined,
    error: null,
    loading: true,
  });
  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    fn()
      .then((data) => live && setState({ data, error: null, loading: false }))
      .catch((e) => live && setState({ data: undefined, error: (e as Error).message, loading: false }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version]);
  return state;
}
