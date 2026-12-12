import { useEffect, useState, type ReactNode } from "react";
import { StudioContext } from "./useStudio.js";
import { createStudioRuntime, type RuntimeOptions } from "./createStudioRuntime.js";
import type { StudioRuntime } from "./contracts.js";

export function StudioRuntimeProvider({
  options,
  children
}: {
  options?: RuntimeOptions;
  children: ReactNode;
}) {
  const [runtime, setRuntime] = useState<StudioRuntime>();
  useEffect(() => {
    const instance = createStudioRuntime(options);
    let active = true;
    void instance.start().then(() => {
      if (active) setRuntime(instance);
    });
    return () => {
      active = false;
      instance.dispose();
    };
  }, [options]);
  if (!runtime)
    return (
      <main className="boot" role="status">
        正在打开本地行程…
      </main>
    );
  return <StudioContext.Provider value={runtime}>{children}</StudioContext.Provider>;
}
