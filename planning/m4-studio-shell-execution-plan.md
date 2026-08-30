# SlothTrip M4 Studio Shell 执行方案

> 状态：READY FOR IMPLEMENTATION
>
> 日期：2026-08-17
>
> 基线：`6d03f26`（M3 PASS）
>
> 产品基线：PRD v0.3.2 / P0 开发计划 v0.4
>
> 范围：仅 M4；不实现真实地图、Provider SDK、任意自然语言解析、内置 AI、部署或 M5 编排能力

## 1. 目标与退出判断

M4 要把 M1 Importer、M2 Workspace Core、M3 Storage 连接成一个真实可操作的本地优先 Studio。首页同时提供“试用示例、和 AI 一起规划、导入已有行程”三条可区分且可互相返回的入口；AI 路径只提供两阶段复制引导，不内置或调用模型。

完成时，用户无需在线地图即可完成：

```text
打开示例
→ 切换日期
→ 调整排序
→ 跨日移动
→ 候选加入
→ 修改预算
→ 修改预约状态
→ Undo / Redo
→ 刷新恢复
→ 导出
→ 重新导入
```

M4 的判断标准不是“页面齐全”，而是以上闭环由同一 Workspace 状态驱动、通过领域命令修改、由 M3 自动保存并可在刷新后恢复。

## 2. 已确认现状

### 可直接复用

- `@slothtrip/importer`：文件/文本统一进入 `runImport()`，含 JSON/YAML、迁移、安全限制与 Preview 分类。
- `@slothtrip/core`：Workspace Mapper、不变量、排序/跨日/候选命令、Undo/Redo、Selectors 与 Export。
- `@slothtrip/storage`：Dexie/Memory Repository、原子导入提交、Autosave、快照、刷新恢复与安全降级。
- `packages/test-fixtures`：清远 3 日示例覆盖时间、候选、费用、来源、预约与保护字段。
- `prototype/`：只作为布局、层级和交互方向参考；不得复制其 standalone state 或业务逻辑。

### 开工前必须补齐

M2 Commands 尚未覆盖 M4 退出流程需要的全部编辑：

- 时间精度、开始时间与停留时长；
- Item 费用与付款状态；
- Item 预约状态；
- Item 来源；
- 预算目标或既有费用金额。

这些能力先在 `@slothtrip/core` 形成类型化命令和测试。React 视图不得直接修改 `WorkspaceDocument`。

## 3. 模块设计

### 3.1 外部 seam：`StudioRuntime`

`StudioRuntime` 是 M4 的深模块。React 只需要学习一组 Studio intent 和只读 selectors；Importer、Core、Storage、Autosave、History 与浏览器下载的编排全部留在实现内部。

```ts
interface StudioRuntime {
  start(): Promise<StudioOutcome>;
  dispatch(intent: StudioIntent): Promise<StudioOutcome>;
  getState(): StudioState;
  subscribe(listener: () => void): () => void;
  dispose(): void;
}
```

`StudioIntent` 只表达用户意图，不暴露 Redux slice action 或 Repository 方法：

```ts
type StudioIntent =
  | { type: "open-example" }
  | {
      type: "copy-official-prompt";
      phase: "discuss" | "generate" | "repair";
      language: "zh-CN" | "en";
    }
  | { type: "import-content"; source: StructuredInputSource }
  | { type: "confirm-import"; decision: ImportConfirmation }
  | { type: "select-day"; dayId: string }
  | { type: "select-item"; itemId?: string }
  | { type: "set-mode"; mode: "plan" | "map" }
  | StudioEditIntent
  | { type: "undo" }
  | { type: "redo" }
  | { type: "restore-snapshot"; snapshotId: string }
  | { type: "export-json" };

type StudioEditIntent =
  | { type: "reorder-item"; itemId: string; targetIndex: number }
  | { type: "move-item"; itemId: string; targetDayId: string; targetIndex: number }
  | { type: "schedule-candidate"; candidateId: string; targetDayId: string; targetIndex: number }
  | { type: "return-item-to-candidates"; itemId: string }
  | { type: "update-item-time"; itemId: string; value: TimeSpec }
  | { type: "update-item-booking"; itemId: string; value?: Booking }
  | { type: "update-expense"; expenseId: string; changes: ExpenseChanges }
  | { type: "update-item-sources"; itemId: string; value: Source[] }
  | { type: "update-trip-budget-target"; value?: Money };
```

接口约束：

- `dispatch()` 不抛出可预期业务错误，返回结构化 outcome；
- Runtime 把 `StudioEditIntent` 转换为 Core Command；View 不构造 `WorkspaceCommand`；
- 所有 Workspace 修改最终经过 `executeWorkspaceCommand()`、Undo/Redo 或明确的导入/恢复/导出边界；
- 视图不读取或保存第二份 Item 顺序、预算汇总、Issue 分组；这些都通过 selectors 派生；
- 公开 selectors 必须暴露 route stale，且不依赖任何地图 SDK；
- 可靠性展示由纯 selectors 从已有 Geo/Transport/Money/Booking 事实保守派生；时间只显示 precision；
- Preview 的 candidate 是隔离导入状态，不是第二份可编辑 Workspace；
- `dispose()` 必须清理 Autosave lifecycle、订阅和未完成 UI side effect。

### 3.2 内部实现：Redux Toolkit

Redux Toolkit 是 `StudioRuntime` 的实现细节，用于可预测的状态转换和 DevTools。React 通过 `StudioRuntimeProvider`、类型化 hooks 和公开 selectors 使用它，不直接 dispatch 内部 slice action。

```ts
interface StudioState {
  session: SessionState;
  workspace: WorkspaceSessionState;
  selection: SelectionState;
  import: ImportState;
  history: WorkspaceHistory;
  persistence: PersistenceState;
  export: ExportState;
}
```

关键状态：

- `session.phase`：`booting | landing | ready | degraded | failed`；
- `workspace.record`：唯一权威 `WorkspaceRecord`；
- `selection.mode`：`plan | map`，M4 中 Map 只显示非阻塞占位并保留 Plan 入口；
- `selection.currentDayId`、`selectedItemId`：M5 Map/Plan 共用契约；
- `selection.inspector`：`item | issues | import | export | null`；
- `import.phase`：`idle | reading | preview | committing | failed`；
- `persistence.status`：直接映射 M3 Autosave 的 `idle | saving | saved | failed | unsaved`；
- `history`：只存 Core patches/inverse patches，不复制 Workspace。

不进入 Redux：Dexie 实例、地图 SDK 实例、DOM `File`、下载 URL、计时器、Provider 请求对象。

### 3.3 内部 seams 与 adapters

| seam       | production adapter                            | test adapter                     | 说明                               |
| ---------- | --------------------------------------------- | -------------------------------- | ---------------------------------- |
| Storage    | `createStorage()` 返回的 Dexie/Memory backend | `MemoryStorage`                  | 已存在两个真实 adapters，直接复用  |
| Clipboard  | `navigator.clipboard.writeText`               | 捕获提示词文本的 memory adapter  | 复制失败返回可理解 outcome         |
| Download   | Blob + object URL + `<a download>`            | 捕获文件名/文本的 memory adapter | 浏览器 side effect 不进入 reducers |
| Clock / ID | `Date` + secure UUID                          | 固定 clock / deterministic ID    | 命令、导出与 E2E 可重复            |

不在 M4 创建 Provider port。只有 M5 出现 Fake/Static 与未来真实 Provider 两个 adapters 时，Provider seam 才成立。

### 3.4 数据流

```mermaid
flowchart LR
  View["React views"] -->|StudioIntent| Runtime["StudioRuntime"]
  Runtime --> Store["Redux Toolkit implementation"]
  Runtime --> Importer["M1 Importer"]
  Runtime --> Core["M2 Commands / History / Selectors / Export"]
  Runtime --> Storage["M3 Repositories / Autosave"]
  Runtime --> Download["Download adapter"]
  Store -->|public selectors| View
```

删除 `StudioRuntime` 后，导入确认、History、Autosave、Storage failover、刷新恢复和导出基线逻辑会重新散落到多个视图；因此它应当承担这些复杂性，而不是成为 pass-through。

## 4. 目录方案

```text
apps/studio/src/
├── app/
│   ├── createStudioRuntime.ts
│   ├── StudioRuntimeProvider.tsx
│   ├── intents.ts
│   ├── outcomes.ts
│   ├── selectors.ts
│   ├── state.ts
│   └── adapters/
├── features/
│   ├── landing/
│   ├── import/
│   ├── plan/
│   ├── candidates/
│   ├── inspector/
│   ├── issues/
│   ├── history/
│   └── export/
├── ui/
│   ├── Button.tsx
│   ├── Dialog.tsx
│   ├── Sheet.tsx
│   └── tokens.css
└── App.tsx
```

不新建 `@slothtrip/studio-runtime` package。当前只有一个调用方，先在 app 内形成深模块；只有出现第二个真实调用方时再抽包。

## 5. 领域命令补齐

在 `@slothtrip/core` 增加最小 M4 命令：

1. `update-item-time`：替换合法 `TimeSpec`；
2. `update-item-booking`：替换或清除合法 `Booking`；
3. `update-expense`：修改既有 Expense 的 money、description、booking status 等允许字段；
4. `update-item-sources`：替换 Item 的类型化 Source 列表并校验稳定 ID；
5. `update-trip-budget-target`：修改或清除旅行预算目标。

规则：

- 命令输入必须有运行时校验，不能只依赖 TypeScript；
- 非法金额、currency、时间、重复 source ID、未知 expense ID 必须返回 `CommandFailure`；
- 每个成功命令产生 patches、inverse patches、affected IDs，并通过 Workspace invariants；
- Undo/Redo 覆盖所有新增命令；
- 导出 round-trip 证明字段不丢失。

若实施审计表明某字段无需在 M4 修改，可缩小表单，但不能绕过退出流程中的预算和预约编辑。

## 6. 导入与导出策略

### 导入

- 文件和粘贴都先转换为同一 `ImportRequest`，再调用 `runImport()`；
- 结构化输入只去除包裹整个内容的单一 Markdown 三反引号围栏；多围栏或围栏外有非空白内容时 blocked；
- BOM、JSON comment、trailing comma 使用 token-aware 解析，智能/全角引号只在结构位置唯一可判定时修复；不得用正则改写字符串或 URL；
- 每项语法修复形成 `RepairAction`；无法唯一判断时 blocked；原文和 line offset 保留，错误位置映射到用户看到的文本；
- Preview 先保存到 M3 `importPreviews`，只有 conformant/recovered 且确认集合精确匹配时才能 `commitImport()`；
- blocked/fatal 只能修正输入或复制修复提示词，不能提交；
- commit 成功后替换当前 Workspace、清空 History、校正 current day/selection，并启动 Autosave。

### 导出

- 导出前运行 Core export gate；fatal/error 阻止下载，warning 保持可见但不伪装为 fatal；
- 浏览器下载通过 Download adapter；测试直接捕获 JSON；
- 下载成功后更新 Workspace envelope 的 `baseRevision`/dirty 基线并持久化，但不进入 Undo；
- Undo 导出前的业务命令后应再次变为 dirty；
- E2E 捕获下载文件并重新走同一 Importer，验证 revision 与 round-trip。

## 7. UI 信息架构

### Landing

- 三个主入口按用户目标组织：打开官方示例、和 AI 一起规划、导入已有行程；
- “和 AI 一起规划”使用两个顺序阶段：先复制只商讨可读方案且禁止 JSON 的提示词，用户确认方案后再复制要求同一对话生成完整 TripSpec 的指令；
- 每个阶段说明目的、完成条件和下一步；阶段 2 明确回到 Studio 导入，Schema 版本放在高级信息中；
- Studio 不读取外部对话、不发送旅行资料，也不把用户进入阶段 2 视为外部 AI 已完成任务；
- “导入已有行程”下提供 JSON/YAML 文件与结构化内容粘贴；
- 打开最近本地草稿；
- 任意引导阶段均可退出，已有 TripSpec 的用户不必经过 AI 路径。

### Workspace Shell

- 顶栏：旅行标题、Plan/Map mode、保存状态、Undo/Redo、问题、导出；
- 日期导航：current day 的唯一入口；
- Plan 主表面：时间线、交通段、日程项目；
- Context Dock：候选池、预算摘要、问题摘要；
- Inspector：选中 Item 的时间、费用、来源、预约、付款、保护等渐进披露编辑；
- Map slot：CSS grid 保留区域；M4 不加载地图 SDK，切到 Map 时显示明确的 M5 占位且 Plan 仍可访问。

桌面端以规划效率为主；移动端可查看、选择、编辑基础字段，复杂编辑进入 Sheet。移动端不要求拖拽，但必须提供菜单/按钮替代操作。

## 8. 依赖策略

冻结技术方向保持不变：

- Redux Toolkit + React Redux：Store 与 React bindings；
- React Aria Components：Button、Dialog、Popover、Tabs、FileTrigger 等可访问交互；
- Tailwind CSS 的 Vite 集成 + TripSpec design tokens：布局与视觉系统；
- dnd-kit：同日排序、跨日移动和候选调度。

M4-A 做一次受控兼容性验证并锁入 pnpm lockfile：

- dnd-kit 只选择一个 API family；优先当前官方 React package，若 React 19/Sortable 合同不满足才采用 legacy core/sortable，禁止混用；
- Keyboard sensor、中文 screen-reader instructions 和 live announcements 是验收项；
- React Aria 优先 components，只有 components 无法满足布局时才下沉 hooks；
- Tailwind 只负责样式，不承载状态机或业务规则。

官方接入参考：

- Redux Toolkit：https://redux-toolkit.js.org/tutorials/quick-start
- React Aria：https://react-spectrum.adobe.com/react-aria/getting-started.html
- dnd-kit accessibility：https://docs.dndkit.com/guides/accessibility
- Tailwind + Vite：https://tailwindcss.com/docs/installation/using-vite

## 9. 分阶段实施与提交

### M4-A：合同与工程基础

交付：

- 安装并锁定 UI/state/drag 依赖；
- 新增上述 Core 命令、runtime validation、Selectors 与 round-trip 测试；
- 固化 `SelectionState`、`StudioIntent`、`StudioOutcome`；
- 固化安全语法 repair 合同与可靠性展示映射；
- 建立 design tokens、基础可访问 UI primitives；
- 增加 `codex/m4-execution.md` 决策/进度记录。

验证：Core unit、Studio typecheck、dependency audit、`pnpm check`。

建议提交：`feat(core): add M4 editing commands`、`feat(studio): establish M4 runtime contracts`。

### M4-B：Runtime、启动与恢复

交付：

- `StudioRuntime` + Redux 内部实现；
- M3 backend bootstrap、recent workspace restore、Memory degraded 状态；
- Autosave/lifecycle；
- Landing / Workspace session 切换；
- Memory adapter 集成测试。

验证：启动、无草稿、刷新恢复、保存失败不显示 saved、dispose 测试。

建议提交：`feat(studio): orchestrate local workspace runtime`。

### M4-C：示例、文件与结构化粘贴

交付：

- 示例入口；
- 扩展 `@slothtrip/prompts`：中英文 discussion prompt 与 generation directive 使用稳定 ID、当前 Schema 元数据和单一导出源；discussion 明确不生成 JSON，generation 明确在同一对话继续并输出完整 JSON；
- 两阶段引导 UI、Clipboard adapter、复制成功/失败反馈，以及回到导入入口的衔接；
- 文件导入与结构化粘贴；
- 严格 fence 清理与 token-aware syntax repair；
- Preview 分类、Issue/repair/确认 UI；
- 原子 commit 后进入 Workspace。

验证：Prompt contract、Clipboard adapter、两阶段 Component/Playwright 流程、Importer integration、blocked 不可提交、recovered 精确确认。

建议提交：`feat(studio): add safe import and preview flow`。

### M4-D：Plan View 与 Inspector

交付：

- Shell、日期导航、日程/交通段卡片；
- 共享 selection；
- 候选、预算、来源、预约、付款与保护；
- 地点、交通、金额和预约的保守可靠性标签；时间只显示 precision；
- Context Dock、Issue 上下文、问题中心；
- 响应式 desktop/mobile 基础。

验证：Selectors/Component tests、键盘焦点、无横向溢出。

建议提交：`feat(studio): build the plan workspace`。

### M4-E：命令、拖拽与 History

交付：

- 同日排序、跨日移动、候选加入/退回；
- dnd-kit pointer + keyboard；
- 菜单/按钮等价操作；
- Undo/Redo 按钮、快捷键、操作描述；
- 每次领域修改触发 Autosave，拖动过程中不写 IndexedDB。

验证：Core command contract、Component drag alternatives、History 与 refresh tests。

建议提交：`feat(studio): connect planning commands and history`。

### M4-F：导出、闭环与加固

交付：

- export gate、JSON download、revision/dirty 更新；
- 下载后重新导入；
- 完整 Playwright 流程；
- 可访问性、响应式和错误状态加固；
- M4 里程碑审查。

验证：`pnpm check`、`pnpm build`、完整 Playwright、`git diff --check`、双轴复审。

建议提交：`feat(studio): complete M4 local planning loop`、`docs: record M4 acceptance`。

## 10. 开发计划追踪

| 原任务                | 落地阶段               | 验收证据                                              |
| --------------------- | ---------------------- | ----------------------------------------------------- |
| T4.1 App Shell        | M4-B、M4-D、M4-E、M4-F | 启动/恢复集成测试、Shell Component、完整 E2E          |
| T4.2 示例与两阶段引导 | M4-C                   | Prompt contract、双语分阶段复制、退出/导入衔接测试    |
| T4.3 结构化内容粘贴   | M4-C                   | JSON/YAML/fence/token-aware repair/行列映射测试       |
| T4.4 导入预览 UI      | M4-C                   | conformant/recovered/blocked 与原子提交测试           |
| T4.5 Plan View 基础   | M4-D                   | 日期、日程、候选、Inspector、共享选择 Component tests |
| T4.6 拖拽与替代操作   | M4-E                   | pointer、keyboard、菜单/按钮等价路径                  |
| T4.7 可靠性展示映射   | M4-A、M4-D             | selector 映射、业务状态并存与 Component tests         |
| T4.8 Issue 上下文展示 | M4-C、M4-D             | Preview、Item、Transport、问题中心测试                |
| T4.9 Undo/Redo UI     | M4-E                   | 多步、描述、快捷键、禁用和恢复边界测试                |
| T4.10 导出 UI         | M4-F                   | gate、下载、revision/dirty、重新导入 E2E              |
| T4.11 响应式基础      | M4-D、M4-F             | desktop/mobile viewport 与键盘 smoke                  |

M5 前置合同由 `selection.currentDayId`、`selection.selectedItemId`、`selection.mode` 和公开 route-stale selector 直接验收；Context Dock 只消费 selectors。

## 11. 测试矩阵

| 层级                | 必测范围                                                                                                                     |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Core unit           | 新命令成功/拒绝、patches、Undo/Redo、invariants、round-trip、可靠性 selectors                                                |
| Runtime integration | bootstrap、intent/outcome、MemoryStorage、Autosave、prompt clipboard、syntax repair、Preview commit、export adapter、dispose |
| Component           | Landing 三路径、两阶段提示词、file/paste、Preview、Plan cards、Inspector、可靠性/业务状态、Issue、保存状态、键盘替代         |
| E2E                 | 两阶段引导到粘贴 Preview；官方示例到导出/重新导入；刷新恢复；blocked import；移动端 smoke                                    |

E2E 使用仅接受 `e2e-m4-*` 数据库名的依赖注入，禁止污染正常产品数据库。

## 12. 退出清单

- [ ] M4-A Core 命令和 Runtime interface 已冻结；
- [ ] 首页三条路径清晰；两阶段提示词来自单一源、可退出且能衔接导入，不调用外部 AI；
- [ ] 文件与粘贴共用 M1 安全流水线；
- [ ] Preview 与 Workspace 隔离，fatal 不可绕过；
- [ ] 歧义 syntax repair blocked；每项自动修复可见且原文/行列映射保留；
- [ ] 所有 UI 编辑只产生 Core command；
- [ ] 可靠性标签只由 selectors 派生，不覆盖时间精度、route status、booking/payment/protection；
- [ ] current day / selected item / mode 可直接供 M5 复用；
- [ ] Autosave 不进入 Undo、不增加业务 revision、不误报 saved；
- [ ] DnD 有键盘和菜单/按钮替代；
- [ ] Export revision/dirty/重新导入闭环通过；
- [ ] 桌面主流程和移动查看无横向溢出；
- [ ] 完整 unit/component/E2E、check、build 与双轴复审 PASS；
- [ ] M4 审查记录为 PASS 后才允许启动 M5。

## 13. 明确不做

- 真实地图、地图瓦片、路线绘制和 MapLibre；
- POI/geocode/route Provider；
- 任意自然语言导入、模型调用或内置 AI；
- 完整 Diff、复杂 A/B 分支、多人协作和云同步；
- 多项目云端列表、账号、后端与部署；
- 手机复杂拖拽和手机导出。
