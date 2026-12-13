import { useSyncExternalStore } from "react";

// Consent is scoped to this origin and tab, including a same-tab refresh.
const flag = "slothtrip.world-map";
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
const demo = new URLSearchParams(window.location.search).get("demo");
const cityDemo = demo === "chengdu" || demo === "tokyo";
function initial() {
  if (cityDemo) return "trip_demo_" + demo;
  try {
    return window.sessionStorage.getItem(flag);
  } catch {
    return null;
  }
}
let enabled = initial();
export function setWorldEnabled(tripId: string, next: boolean) {
  enabled = next ? tripId : null;
  try {
    if (!cityDemo) {
      if (next) window.sessionStorage.setItem(flag, tripId);
      else window.sessionStorage.removeItem(flag);
    }
  } catch {
    /* in-memory only */
  }
  for (const fn of listeners) fn();
}
export function useWorldEnabled(tripId: string) {
  return useSyncExternalStore(
    subscribe,
    () => enabled === tripId,
    () => false
  );
}
