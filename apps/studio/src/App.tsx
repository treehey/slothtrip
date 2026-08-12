import { FIRST_GENERATION_PROMPTS } from "@slothtrip/prompts";
import { TRIPSPEC_SCHEMA_VERSION } from "@slothtrip/schema";
import { M3PersistenceProbe } from "./M3PersistenceProbe.js";

const M3_E2E_PROBE_PREFIX = "e2e-m3-";

const promptLanguages = FIRST_GENERATION_PROMPTS.map((prompt) => prompt.language).join(" / ");

export function App() {
  const parameters = new URLSearchParams(window.location.search);
  const m3DatabaseName = parameters.get("m3-persistence-probe");
  if (m3DatabaseName?.startsWith(M3_E2E_PROBE_PREFIX))
    return <M3PersistenceProbe databaseName={m3DatabaseName} />;

  return (
    <main className="studio-shell">
      <section className="studio-card" aria-labelledby="studio-title">
        <p className="eyebrow">M3 · Local Persistence</p>
        <h1 id="studio-title">SlothTrip Studio</h1>
        <p className="summary">本地优先的开放行程编排工具正在初始化。</p>
        <dl className="readiness-list">
          <div>
            <dt>Schema</dt>
            <dd>TripSpec {TRIPSPEC_SCHEMA_VERSION}</dd>
          </div>
          <div>
            <dt>Official prompts</dt>
            <dd>{promptLanguages}</dd>
          </div>
          <div>
            <dt>Current scope</dt>
            <dd>Local persistence complete; M4 visual workbench next</dd>
          </div>
        </dl>
        <p className="notice" role="status">
          M3 已实现本地工作区、快照与刷新恢复。M4 将进入可视化工作台；地图与行程编辑 UI
          尚未在此壳中实现。
        </p>
      </section>
    </main>
  );
}
