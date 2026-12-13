/*
  The sandbox tour's plumbing, kept apart from its UI (components/Tour.tsx):
  - the tour's own state (off / invite / on / end, and the step), kept for the session so a
    reload carries on where it was;
  - drafts: values the tour hands to a form before it opens it (the offer to Ada, her name);
  - signals: things a screen reports that aren't sandbox state (the result of a check).
  Nothing here runs unless the tour is started, and the tour exists only in sandbox builds.
*/
import { useEffect, useSyncExternalStore } from "react";

export type TourPhase = "off" | "invite" | "on" | "end";
export interface TourState {
  phase: TourPhase;
  step: number;
}

const KEY = "proofpass.tour";
const SEEN = "proofpass.tour.seen";

function load(): TourState {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as TourState;
  } catch {
    /* storage unavailable */
  }
  return { phase: "off", step: 0 };
}

let state: TourState = load();
const subs = new Set<() => void>();

export function setTour(next: Partial<TourState>) {
  state = { ...state, ...next };
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable */
  }
  subs.forEach((f) => f());
}

export function useTourState(): TourState {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => state,
  );
}

/** The invitation shows once per browser; starting or dismissing it counts as seen. */
export const tourSeen = {
  get(): boolean {
    try {
      return window.localStorage.getItem(SEEN) === "1";
    } catch {
      return true;
    }
  },
  set() {
    try {
      window.localStorage.setItem(SEEN, "1");
    } catch {
      /* storage unavailable */
    }
  },
};

/* ——— drafts ——— */

const drafts = new Map<string, Record<string, string>>();

export function setDraft(key: string, values: Record<string, string>) {
  drafts.set(key, values);
  window.dispatchEvent(new CustomEvent("pp-draft", { detail: key }));
}

/** A form calls this to take a draft meant for it: on mount, and whenever one arrives. */
export function useDraft(key: string, apply: (values: Record<string, string>) => void) {
  useEffect(() => {
    const take = () => {
      const v = drafts.get(key);
      if (!v) return;
      drafts.delete(key);
      apply(v);
    };
    take();
    const on = (e: Event) => {
      if ((e as CustomEvent<string>).detail === key) take();
    };
    window.addEventListener("pp-draft", on);
    return () => window.removeEventListener("pp-draft", on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

/* ——— signals ——— */

export function tourSignal(name: string, data?: unknown) {
  window.dispatchEvent(new CustomEvent("pp-tour", { detail: { name, data } }));
}

export function onTourSignal(fn: (name: string, data: unknown) => void): () => void {
  const on = (e: Event) => {
    const d = (e as CustomEvent<{ name: string; data: unknown }>).detail;
    fn(d.name, d.data);
  };
  window.addEventListener("pp-tour", on);
  return () => window.removeEventListener("pp-tour", on);
}
