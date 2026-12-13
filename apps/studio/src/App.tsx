import { useEffect, useState } from "react";
import { StudioRuntimeProvider } from "./app/StudioRuntimeProvider.js";
import { useStudio } from "./app/useStudio.js";
import { M3PersistenceProbe } from "./M3PersistenceProbe.js";
import { Plan } from "./Plan.js";
import { Landing, Guide, ImportPanel } from "./Start.js";
import { Guidebook } from "./Guidebook.js";

export function App() {
  const params = new URLSearchParams(window.location.search);
  const demo = params.get("demo") === "1";
  const databaseName = params.get("studio-test");
  const options = demo
    ? { demo: true, overview: params.get("map") === "all" }
    : databaseName && /^e2e-m4-[a-z0-9-]{1,64}$/.test(databaseName)
      ? { storage: { databaseName } }
      : undefined;
  const probe = params.get("m3-persistence-probe");
  if (!demo && probe?.startsWith("e2e-m3-")) return <M3PersistenceProbe databaseName={probe} />;
  return (
    <StudioRuntimeProvider options={options}>
      <Session startGuide={!demo && params.get("guide") === "1"} />
    </StudioRuntimeProvider>
  );
}

function Session({ startGuide }: { startGuide: boolean }) {
  const { state, dispatch } = useStudio();
  const [home, showHome] = useState(false);
  const [panel, open] = useState<"ai" | "file" | "guidebook" | null>(
    startGuide ? "guidebook" : null
  );
  const record = state.workspace.record;
  function choose(which: "ai" | "file" | "example" | "guidebook") {
    if (which === "example") void dispatch({ type: "open-example" });
    open(which === "example" ? "file" : which);
  }
  function close() {
    void dispatch({ type: "cancel-import" });
    open(null);
  }
  function done() {
    showHome(false);
    open(null);
  }
  useEffect(() => {
    if (!startGuide) return;
    // A refresh after starting a trip should return to the saved itinerary.
    const url = new URL(window.location.href);
    url.searchParams.delete("guide");
    window.history.replaceState(null, "", url);
  }, [startGuide]);
  if (state.session.phase === "failed")
    return (
      <main className="boot" role="alert">
        无法读取本地行程。请检查浏览器存储权限。
        <button className="secondary" onClick={() => window.location.reload()}>
          重新打开
        </button>
      </main>
    );
  return (
    <>
      {state.session.phase === "degraded" && (
        <div className="warning" role="alert">
          仅在内存中编辑，刷新会丢失本次修改。请在离开前导出行程。
        </div>
      )}
      {!record || home ? (
        <Landing resume={() => showHome(false)} open={choose} />
      ) : (
        <Plan
          home={() => showHome(true)}
          startImport={() => choose("file")}
          startGuidebook={() => choose("guidebook")}
        />
      )}
      {panel === "ai" && <Guide close={() => open(null)} enter={() => open("file")} />}
      {panel === "file" && <ImportPanel close={close} done={done} />}
      <Guidebook active={panel === "guidebook"} close={close} done={done} />
    </>
  );
}
