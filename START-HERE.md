# SlothTrip 开工入口

## 当前状态

PRD v0.3.2、技术选型、系统架构、Schema 1.1.0 和 P0 开发计划 v0.4 已整理为单一入口。M0 已完成仓库与契约，M1 已完成安全导入流水线，M2 已完成纯领域工作区核心。

> **2026-12-12，`rescue/studio` 已完成本地工作台。** 原规划分支停在 `dfa20d5`。本分支包括之前独立工作树中的 7 个提交及后续实现，功能验收点为 `3d22440`。先查 [工作树](AGENTS.md) 和 [M4 审查](docs/milestone-reviews/m4.md)。

> **2026-12-13，地图演示已发布。** [成都](https://treehey.github.io/slothtrip/?demo=chengdu)、[东京](https://treehey.github.io/slothtrip/?demo=tokyo)、[西湖](https://treehey.github.io/slothtrip/?demo=1&map=all)和[粘贴 AI 回复](https://treehey.github.io/slothtrip/?guide=reply)由 `gh-pages` 静态分支提供。实现请看本地 `rescue/studio` 和 [执行记录](codex/m4-execution.md)。演示与个人草稿隔离，刷新会重置演示。

## 使用方法

1. 在仓库根运行 `git status -sb` 和 `git log -1 --oneline`，确认本树包含工作台实现。
2. 用 Node.js 22.12+（22.x）和 pnpm 10。首次运行 `pnpm install --frozen-lockfile`，再运行 `pnpm start` 或双击根目录的 `启动 SlothTrip.cmd`。开发热更新用 `pnpm dev`。
3. 先走一遍[攻略整理和路线编辑](README.md#从攻略开始)。可点「直接写或粘贴路线」再填入示例，确认后拖动站号、换入备选、添加一天，保存后刷新检查。清远示例继续用于验证复杂行程，导出前要逐项确认五处地点。
4. 改动后运行 `pnpm check`、`pnpm build`、`pnpm test:e2e`。按 [执行记录](codex/m4-execution.md) 接续。验证地图时还要切换全程与当天、点站、换入备选、选点添加和阻断地图数据文件。再用「交给 AI 继续改」检查顺序和隐私选项，确认取消新版预览能回到原行程。攻略只通过手动复制交给外部 AI，不使用站内模型或 AI API。西湖用本地 SVG，P0 之后的全球底图按选择加载 OpenFreeMap 图块，地名查找在本机进行。测一次拒绝加载底图和地名库的情况。完整 M5 和 Today / Next 仍待验收。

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

M4 本地验收覆盖 Studio Shell、日程、导入导出、两阶段外部 AI 复制引导和响应式编辑。后续的攻略入口将短文本编译成 TripSpec，复用隔离预览。行程编辑、路线图与相对方位共用 Workspace。可从 `apps/studio/src/Guidebook.tsx`、`apps/studio/src/Route.tsx` 和 `apps/studio/e2e/route.spec.ts` 追踪实际行为。

外部 AI 由用户自行选择和发送，应用不调用模型或读取外部对话。真实地图、Provider、Today / Next 属于 M5。语义修改摘要和安全重导入属于 P1，Skill Preview 属于 M7 发布后的 M8。
