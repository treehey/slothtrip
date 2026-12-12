import { useState } from "react";
import { StudioRuntimeProvider } from "./app/StudioRuntimeProvider.js";
import { useStudio } from "./app/useStudio.js";
import { M3PersistenceProbe } from "./M3PersistenceProbe.js";
import { Landing, Guide, ImportPanel } from "./Start.js";

export function App() {
  const params = new URLSearchParams(window.location.search);
  const probe = params.get("m3-persistence-probe");
  if (probe?.startsWith("e2e-m3-")) return <M3PersistenceProbe databaseName={probe} />;
  return (
    <StudioRuntimeProvider>
      <Session />
    </StudioRuntimeProvider>
  );
}

function Session() {
  const { state, dispatch } = useStudio();
  const [home, showHome] = useState(false);
  const [panel, open] = useState<"ai" | "file" | null>(null);
  const record = state.workspace.record;
  function choose(which: "ai" | "file" | "example") {
    if (which === "example") void dispatch({ type: "open-example" });
    open(which === "ai" ? "ai" : "file");
  }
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
        <main className="landing">
          <button className="secondary" onClick={() => showHome(true)}>
            回到首页
          </button>
          <h1>{record.domain.trip.title}</h1>
          {record.domain.dayOrder.map((id) => (
            <p key={id}>{record.domain.daysById[id]?.title}</p>
          ))}
        </main>
      )}
      {panel === "ai" && <Guide close={() => open(null)} enter={() => open("file")} />}
      {panel === "file" && (
        <ImportPanel
          close={() => {
            void dispatch({ type: "cancel-import" });
            open(null);
          }}
          done={() => {
            showHome(false);
            open(null);
          }}
        />
      )}
    </>
  );
}
