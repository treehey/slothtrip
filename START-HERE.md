# SlothTrip 开工入口

## 当前状态

PRD v0.3.2、技术选型、系统架构、Schema 1.1.0 和 P0 开发计划 v0.4 已整理为单一入口。M0 已完成仓库与契约，M1 已完成安全导入流水线，M2 已完成纯领域工作区核心。

> M3 本地持久化已通过最终验收；M4 实施方案已就绪，当前从 M4-A 契约与工程基础开始。

## 使用方法

1. 在本目录打开 Codex；
2. 阅读 `README.md` 和 `docs/README.md`；
3. 查看 [M2 审查记录](docs/milestone-reviews/m2.md)；
4. 阅读 `codex/03-storage-m3.md` 与 M3 执行/审查记录，确认已通过的存储边界；
5. 阅读 `planning/m4-studio-shell-execution-plan.md`，按 M4-A—M4-F 实施；完成后运行 `codex/milestone-review.md` 更新里程碑审查；
6. 后续严格按编号推进。

不要一次把后续所有里程碑交给 Codex。分阶段验收能够防止架构偏移、伪完成和大范围返工。

## 规范源与冲突处理

先按以下顺序阅读：

1. `docs/slothtrip-prd-v0.3.2-human-agent-visual-planning.md`
2. `docs/slothtrip-system-architecture-v0.1.md`
3. `CONTEXT.md`
4. `planning/slothtrip-p0-devplan-v0.4.md`
5. `schema/tripspec.schema.v1.1.0.json`
6. `docs/slothtrip-technical-research-selection-v0.1.md`

权威性按问题类型划分：PRD v0.3.2 决定产品定位、优先级和 M4 之后的体验；Schema JSON 决定标准文件结构；架构 v0.1 决定领域语义和模块边界；开发计划 v0.4 保留 M0–M3、修订 M4–M7，并把 M8 隔离为发布后的 Companion Track；技术报告决定技术选型。详细规则见 `docs/README.md`。

`docs/archive/` 只用于追溯，永远不覆盖上述规范源。

## 已完成基线与当前边界

M2 已完成：

- M1 的安全导入、迁移、问题与隔离预览；
- Workspace DTO Mapper、领域不变量、selectors 和十条编辑命令；
- Immer patches 驱动的 Undo/Redo、交通 stale 与候选关系；
- 受 Schema/语义门禁保护的无损导出与 M1 往返验证。

M2 不包含：

- Dexie、自动保存、快照或原子导入提交；
- Redux/React UI、地图或 Provider SDK；
- 自动调用 AI 或业务后端。

M3 已在上述纯领域层外完成：

- Dexie/Memory Repository 与刷新恢复；
- 原子导入提交、快照和保留策略；
- Autosave、失败状态和安全内存降级；
- 最终审查记录见 `docs/milestone-reviews/m3.md`。

当前 M4 只建设 Studio Shell、Plan View、导入/导出 UI、两阶段外部 AI 复制引导、可靠性展示、编辑编排和响应式基础。该引导不调用模型或读取外部对话，已有 TripSpec 的用户可以跳过。真实地图、Provider、Today / Next 属于 M5；语义修改摘要和安全重导入属于 P1；Skill Preview 属于 M7 发布后的 M8。
