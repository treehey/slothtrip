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
        <p className="eyebrow">M0 · Repository &amp; Contract</p>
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
            <dd>Development infrastructure only</dd>
          </div>
        </dl>
        <p className="notice" role="status">
          开发中：导入、地图、持久化与行程编辑将在后续里程碑按顺序加入。
        </p>
      </section>
    </main>
  );
}
