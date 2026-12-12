import { createContext, useContext, useSyncExternalStore } from "react";
import type { StudioRuntime } from "./contracts.js";

export const StudioContext = createContext<StudioRuntime | null>(null);
export function useStudio() {
  const runtime = useContext(StudioContext);
  if (!runtime) throw new Error("StudioRuntimeProvider missing");
  const state = useSyncExternalStore(runtime.subscribe, runtime.getState);
  return { state, dispatch: runtime.dispatch };
}
