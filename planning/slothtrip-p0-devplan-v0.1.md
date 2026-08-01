# SlothTrip P0 开发计划 v0.1

> 状态：Ready for M0  
> 日期：2026-08-01  
> 产品基线：SlothTrip Studio PRD v0.2 — Architecture Ready  
> 架构基线：SlothTrip 系统架构设计 v0.1  
> 数据契约：TripSpec Schema 1.1.0  
> 目标：完成无需账号、业务后端和用户 API Key 的导入—编辑—导出 P0 闭环

---

## 1. 开发结论

SlothTrip 已达到开始 M0 的条件；M0 退出标准通过前不得开始 M1。

实施顺序冻结为：

```text
M0 仓库与契约
→ M1 导入流水线
→ M2 工作区领域核心
→ M3 本地持久化
→ M4 编排模式与完整闭环
→ M5 静态地图模式
→ M6 实时 Provider 技术验证
→ M7 P0 加固与发布
```

第一轮 Codex 只执行 **M0**，不得提前建设页面业务、实时地图、AI Diff、手机导出或 P1 功能。

每个任务必须满足：

1. 任务范围明确；
2. 依赖已完成；
3. 自动测试通过；
4. 文档同步；
5. 不引入未批准的产品决策；
6. 任务结束后生成可审查的交付说明。

---

## 2. P0 完成定义

用户能够：

1. 打开在线 Demo；
2. 加载清远示例；
3. 导入有效 TripSpec JSON；
4. 导入含可恢复问题的 YAML，并在隔离预览中确认；
5. 查看问题摘要；
6. 进入编排模式；
7. 调整项目顺序和日期；
8. 管理候选项目；
9. 修改时间、交通、预算、来源、预约和保护状态；
10. 多步 Undo/Redo；
11. 刷新页面后恢复本地草稿；
12. 在地图模式查看地点和路线；
13. 地图不可用时继续编辑；
14. 导出符合 Schema 1.1.0 的 JSON；
15. 将导出文件重新导入，稳定 ID 和业务数据无损。

---

## 3. 范围冻结

### 3.1 P0 必做

- Schema 1.1.0 与迁移；
- 中英文首次生成提示词；
- 导入错误修复提示词；
- JSON/YAML 导入；
- 固定导入流水线；
- Issue 统一模型；
- 隔离导入预览；
- 工作区双模型；
- 编排模式；
- 候选池基础操作；
- 基础交通段；
- 预算、来源、预约、保护状态；
- 多步 Undo/Redo；
- Dexie 草稿、快照和原子导入；
- JSON 标准导出；
- MapLibre 静态地图与降级 Surface；
- 示例预计算路线；
- GitHub Pages；
- 自动测试和无障碍基础。

### 3.2 P0 不做

- 内置 AI；
- 账号和业务后端；
- 云同步和实时协作；
- AI 语义 Diff；
- 完整 A/B 临时方案比较；
- 本地版本历史 UI；
- 手机自包含只读导出；
- 手机轻量编辑；
- 完整 AA 分账；
- 自动抓取攻略；
- 实时天气；
- 全局最优路线；
- Tauri；
- 全球离线底图；
- 自建路线引擎。

---

## 4. 里程碑总览

| 里程碑 | 目标 | 主要交付 | 退出标准 |
|---|---|---|---|
| M0 | 仓库与契约可持续开发 | Monorepo、Schema、提示词、Fixtures、CI | install/lint/typecheck/test/build 全通过 |
| M1 | 文件可安全进入隔离预览 | Parser、Migration、Validator、Normalizer、Issue | 有效/恢复/阻塞三类文件测试通过 |
| M2 | 业务状态可编辑并无损导出 | Domain、Commands、Undo/Redo、Export | Round-trip 和命令逆操作测试通过 |
| M3 | 工作区可恢复且导入原子化 | Dexie、Autosave、Snapshot、Repository | 刷新恢复、失败回滚测试通过 |
| M4 | 不依赖地图完成产品闭环 | Studio Shell、Plan View、Import UI、Export UI | 用户可完成导入—编辑—导出 |
| M5 | 地图成为可视化增强 | Static Provider、Map View、PMTiles、降级 | 无 Key 地图可用，失败不阻塞编辑 |
| M6 | 决定实时地图是否进入 P0 发布 | Provider Spike 与 Adapter | 通过门禁才合入；失败则延期 |
| M7 | P0 可公开发布 | E2E、性能、无障碍、README、Pages | Release checklist 全通过 |

---

## 5. M0：仓库与契约

## M0 目标

建立一个能够长期演进的 pnpm workspace，并把已经冻结的 Schema、示例、提示词和质量门禁变成仓库中的可执行资产。

## T0.1 仓库初始化

**交付**

```text
slothtrip/
├── apps/studio/
├── packages/schema/
├── packages/core/
├── packages/importer/
├── packages/map-provider/
├── packages/storage/
├── packages/prompts/
├── packages/test-fixtures/
├── examples/
├── docs/
├── tooling/
├── package.json
├── pnpm-workspace.yaml
├── tsconfig.base.json
└── README.md
```

**要求**

- Node.js 22 LTS（至少 22.12）；
- pnpm 10，并在根 `package.json` 中固定完整版本；
- TypeScript strict；
- ESM；
- 不引入 Turborepo；
- 包名使用 `@slothtrip/*`；
- Studio 使用 Vite + React + TypeScript；
- 根命令统一驱动全部包。

**验收**

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

全部成功。

---

## T0.2 代码质量与工具链

**交付**

- ESLint flat config；
- Prettier；
- TypeScript project references 或等价可维护配置；
- Vitest；
- React Testing Library 基础配置；
- Playwright 骨架；
- `check` 聚合命令；
- `.editorconfig`；
- `.gitignore`；
- Node/pnpm 版本约束。

**根脚本**

```json
{
  "dev": "...",
  "build": "...",
  "test": "...",
  "test:unit": "...",
  "test:e2e": "...",
  "typecheck": "...",
  "lint": "...",
  "format:check": "...",
  "check": "..."
}
```

**验收**

- 故意制造类型错误时 typecheck 失败；
- 故意制造 lint 错误时 lint 失败；
- 一个示例单元测试和一个空壳 E2E smoke test 通过。

---

## T0.3 Schema 1.1.0 包

**交付**

- `tripspec.schema.json`；
- Schema 版本常量；
- 外部 DTO 类型；
- Ajv 2020 validator factory；
- `ajv-formats` 初始化；
- 1.0.0 → 1.1.0 migration 接口；
- Schema 校验测试；
- 示例文件校验命令。

**约束**

- Ajv strict mode；
- 必须注册 Schema 使用的 `date`、`date-time` 和 `uri` formats；
- 不使用 `removeAdditional`；
- 未知合法 `extensions` 不删除；
- Schema 包不得依赖 React、Redux、Dexie 或地图 SDK。

**测试**

- 1.1.0 清远示例 PASS；
- 最小示例 PASS；
- 缺失必填字段 FAIL；
- 错误 CRS FAIL；
- 错误 `end_day_offset` FAIL；
- 未知 extension PASS 并保留。

---

## T0.4 官方提示词包

**交付**

- 中文首次生成提示词；
- 英文首次生成提示词；
- 导入错误修复提示词模板；
- Prompt metadata；
- 与 Schema 版本绑定；
- Studio 和 README 可读取的统一源文件。

**测试**

- 每个提示词声明 Schema 1.1.0；
- 首次生成提示词要求只输出完整 JSON；
- 修改提示词要求保留稳定 ID 和人工数据；
- 修复提示词预留结构化 Issue 摘要插槽；
- 不绑定特定 AI 服务。

---

## T0.5 Fixtures

至少建立：

```text
valid/
  minimal-1.1.0.json
  qingyuan-3d2n-1.1.0.json

migrations/
  minimal-1.0.0.json

recoverable/
  missing-coordinate.json
  missing-budget.yaml
  unknown-crs.json
  incomplete-transport.json

confirm-required/
  duplicate-id.json
  invalid-reference.json
  candidate-link-mismatch.json
  overnight-ambiguous.json

fatal/
  invalid-json.json
  invalid-yaml.yaml
  unsupported-version.json
  missing-trip.json

round-trip/
  extensions.json
  booking-protection.json
```

Fixtures 是测试资产，不只用于手工演示。

---

## T0.6 CI

GitHub Actions 至少执行：

```bash
pnpm install --frozen-lockfile
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test:unit
pnpm build
```

E2E 可以在 M4 后加入必过门禁。

**退出标准**

- 新仓库从零安装成功；
- CI 绿色；
- Schema 与示例校验通过；
- 所有包边界能够编译；
- README 说明当前项目状态和非目标；
- 未实现业务功能时不伪装为可用产品。

---

## 6. M1：导入流水线

## M1 目标

将文件安全、可解释地转换为隔离 `ImportPreview`，不修改正式工作区。

## T1.1 文件读取与格式识别

- 输入 `Uint8Array`；
- UTF-8 检查；
- JSON/YAML 识别；
- 文件名和媒体类型只作为提示；
- 解析错误带行列信息；
- 不接受可执行内容。

## T1.2 安全限制

冻结并实现：

- 10 MiB；
- YAML alias 50；
- 嵌套深度 64；
- Days 100；
- Places 1,000；
- Items 5,000；
- Candidates 2,000；
- Sources 10,000；
- 单字符串 100,000 字符。

超过限制生成 fatal Issue。

## T1.3 Schema 校验与错误映射

- Ajv error → `TripIssue`；
- 保留 `documentPath`；
- UI 不直接显示 Ajv 原始英文；
- 错误指纹稳定。

## T1.4 版本迁移

- 识别 1.0.0 和 1.1.0；
- 1.0.0 显式迁移；
- 缺失 CRS → UNKNOWN；
- 缺失 candidate state → available；
- 不自动伪造 candidate 双向关系；
- migration 产生 repair/Issue。

## T1.5 容错标准化

允许：

- 补可选空数组；
- 补明确默认状态；
- 标准化内部表示。

禁止静默：

- 重建稳定 ID；
- 删除未知字段；
- 自动选歧义地点；
- 断开无效引用；
- 推断跨午夜。

## T1.6 业务语义校验

覆盖：

- ID 唯一；
- 所有引用有效；
- 日期范围；
- 候选双向关系；
- 起终点；
- 交通段端点；
- 跨午夜；
- extension 可序列化；
- 预算单位；
- 地点匹配状态。

## T1.7 ImportPreview 聚合

输出：

```ts
{
  status: "blocked" | "recovered" | "conformant",
  issues,
  repairs,
  summary,
  normalizedCandidate
}
```

导入摘要必须从 Issue 聚合，不能维护第二套错误统计。

## T1.8 错误修复提示词生成

- 将可公开的 Issue 摘要嵌入修复提示词；
- 不包含浏览器路径、API Key 或无关隐私；
- 要求 AI 返回完整 Schema 1.1.0 JSON；
- 不把修复结果自动写入工作区。

**M1 退出标准**

- Fixture 三种状态全部正确；
- 当前 Workspace 模拟对象不被导入流程改变；
- 解析、Schema、标准化和语义 Issue 可定位；
- 测试覆盖所有致命和必须确认类别。

---

## 7. M2：工作区领域核心

## M2 目标

建立规范化工作区、领域命令、多步 Undo/Redo 和标准导出。

## T2.1 DTO ↔ Domain Mapper

- `TripSpecDocument → WorkspaceDocument`；
- `WorkspaceDocument → TripSpecDocument`；
- 保留 extensions；
- 文件层交通段转领域独立实体；
- 候选双向关系映射；
- 不带入 UI 状态。

## T2.2 领域不变量

至少：

- dayOrder 与 daysById 一致；
- item 只属于一个日期；
- itemOrder 无重复；
- 候选和 scheduled item 双向一致；
- transport destination 存在；
- expense 引用完整；
- 稳定 ID 不因排序变化。

## T2.3 Selectors

- 当前日期日程；
- 排序项目；
- 每日/总计/人均预算；
- 缺失预算；
- 地图 marker model；
- 路线 stale；
- Issue 分组；
- 候选分类。

## T2.4 领域命令

至少实现：

- ReorderItem；
- MoveItemToDay；
- UpdateItemField；
- ScheduleCandidate；
- ReturnItemToCandidatePool；
- ConfirmPlaceMatch；
- ApplyRouteSuggestion；
- SetManualTransport；
- LockValue；
- UnlockValue。

## T2.5 Undo/Redo

- Immer patches / inverse patches；
- 默认 100 条；
- 连续多步；
- 新命令清空 redo；
- 导入和恢复快照不进普通历史；
- Provider 网络返回不进历史，用户应用建议才进历史。

## T2.6 交通段重建和 stale 规则

- 交通段属于后一个项目；
- 排序后重算端点；
- 端点变化标记 stale；
- 人工锁定值不删除；
- 第一项可使用 day.start_place_id；
- geometry 不进 Domain。

## T2.7 候选关系

完整测试：

- 候选加入；
- 候选退回；
- 普通 Item 退回时新建候选；
- Undo/Redo；
- 双向关系损坏检测。

## T2.8 Export Pipeline

- Domain → DTO；
- Schema 校验；
- Semantic 校验；
- 阻塞和 warning 分类；
- revision 策略；
- JSON 序列化；
- Round-trip。

**M2 退出标准**

- 所有命令正向和逆向测试通过；
- Round-trip 保留稳定 ID、来源、备注、预算、预约、保护、extensions、候选关系和 CRS；
- 导出失败不改变 revision；
- 无 DOM、Redux UI、Dexie 或地图 SDK 依赖。

---

## 8. M3：本地持久化

## M3 目标

工作区可恢复，导入提交原子化，存储失败不会伪装为成功。

## T3.1 Dexie 数据库

表：

- workspaces；
- snapshots；
- import_previews；
- provider_cache；
- settings。

## T3.2 Repository 接口

- WorkspaceRepository；
- SnapshotRepository；
- ImportPreviewRepository；
- ProviderCacheRepository；
- SettingsRepository。

业务层依赖接口，Studio 组装 Dexie 实现。

## T3.3 导入原子提交

同一 transaction：

1. 旧 Workspace Snapshot；
2. 写新 Workspace；
3. Preview 标记 committed；
4. 设置最近 Workspace。

任一步失败全部回滚。

## T3.4 Autosave

- 领域命令后 debounce 750 ms；
- pagehide/visibilitychange flush；
- 不修改 revision；
- 不进入 Undo；
- 保存失败生成 Issue。

## T3.5 恢复与清理

- 刷新恢复；
- 数据库版本迁移；
- 清空工作区；
- 过期 import preview；
- Provider cache TTL；
- Snapshot 保留策略。

## T3.6 内存降级

IndexedDB 不可用或配额不足时：

- 工作区保持可编辑；
- 明确显示未保存；
- 导出仍可用；
- 禁止显示“已保存”。

**M3 退出标准**

- fake-indexeddb 单元测试通过；
- Playwright 刷新恢复通过；
- 事务失败回滚；
- 存储错误不会丢掉内存工作区。

---

## 9. M4：Studio Shell 与编排模式

## M4 目标

在没有地图 Provider 的情况下，完成用户可操作的 P0 主闭环。

## T4.1 App Shell

- 首页；
- 导入入口；
- 工作区；
- Map/Plan 模式切换占位；
- 当前日期；
- 问题中心；
- 导出入口；
- 本地保存状态。

不建设多项目云端列表。

## T4.2 示例与提示词

- 试用清远示例；
- 提示词中英文切换和复制；
- Schema 版本展示；
- 修复提示词入口。

## T4.3 导入预览 UI

- conformant/recovered/blocked；
- Issue 分组；
- repair 展示；
- 必须确认；
- 不允许 fatal 提交；
- 当前工作区隔离。

## T4.4 问题中心

- 严重级别；
- 来源阶段；
- Day/Place/Item 归属；
- 跳转；
- open/resolved/ignored；
- fatal 不可忽略绕过。

## T4.5 Plan Mode

- 日期导航；
- 日程项目；
- 时间精度；
- 停留时长；
- 交通段；
- 项目详情；
- 预算；
- 来源；
- 预约；
- 保护状态；
- 渐进披露。

## T4.6 拖拽与替代操作

- 同日排序；
- 跨日移动；
- 候选加入；
- 正式项目退出；
- dnd-kit 键盘支持；
- 提供菜单/按钮替代拖拽。

## T4.7 Undo/Redo UI

- 多步；
- 操作描述；
- 键盘快捷键；
- 禁用状态；
- 导入/恢复边界明确。

## T4.8 导出 UI

- 导出前问题检查；
- JSON 下载；
- revision 变化；
- 导出成功后 dirty false；
- 重新导入验证。

## T4.9 响应式 P0

- 电脑端为主要规划终端；
- 手机尺寸可打开和查看；
- 手机编辑不作为验收目标；
- 不为移动端单独开发复杂编排。

**M4 退出标准**

一条 Playwright 流程完成：

```text
加载示例
→ 调整排序
→ 候选加入
→ 修改预算
→ Undo / Redo
→ 导出
→ 重新导入
```

全过程不调用在线地图。

---

## 10. M5：静态地图模式

## M5 目标

实现地图优先的可视化体验，同时保证完全无 Key 和可降级。

## T5.1 Provider Contracts

- MapSurfaceAdapter；
- PlaceSearchAdapter；
- GeocodingAdapter；
- RouteCalculationAdapter；
- ProviderBundle；
- capability；
- contract tests。

## T5.2 Fake Provider

- 固定 POI；
- 固定路线；
- 成功/失败/超时/取消；
- Playwright 可控。

## T5.3 Static Map Surface

- MapLibre GL JS；
- 裁剪 PMTiles；
- 自托管 sprites/fonts；
- 清远示例坐标；
- 预计算路线；
- 不请求 OSM 官方公共瓦片。

## T5.4 Coordinate Surface 降级

- 使用真实坐标投影点和连线；
- 不虚构道路；
- UNKNOWN CRS 提示；
- MapLibre 失败时自动降级。

## T5.5 Map Mode

- 地图占主空间；
- 编号节点；
- 类别、候选、待确认状态；
- 当前路线；
- 底部时间轨道；
- 地图与 Plan 双向定位；
- 日期切换；
- 路线问题叠加。

## T5.6 静态路线 stale

排序或跨日后：

- 旧路线保留但标记 stale；
- 可显示简单直线或预计算替代；
- 不伪装为已实时验证；
- 问题中心同步。

## T5.7 Provider 故障测试

- 地图脚本加载失败；
- PMTiles 失败；
- route 数据缺失；
- UI 继续编辑、保存和导出。

**M5 退出标准**

- 无 API Key 可完成示例；
- Map/Plan 数据同步；
- 地图失败不影响 P0 闭环；
- 桌面和手机查看可用。

---

## 11. M6：实时 Provider Spike

## 决策

M6 **不进入第一轮编码，也不阻塞 M0–M5**。

静态地图完成后，再以独立 Spike 验证首个中国实时 Provider。通过以下门禁后才合入 P0 发布分支：

- Web 部署可接受；
- Key/AK 和白名单方案符合服务条款；
- 地图、POI、地理编码和路线能力可隔离；
- 坐标系输入输出明确；
- 失败可降级；
- SDK 不泄漏到 Core；
- 额度和错误可识别；
- 隐私披露可实现；
- 自动测试可使用 Fake Provider 替代。

若 Spike 未通过：

- P0 仍以 Static Provider + 手动地点确认发布；
- 实时地点搜索和路线计算延期；
- README 明确能力边界；
- 不为迎合 Provider 临时建设业务后端。

---

## 12. M7：P0 加固与发布

## T7.1 E2E

覆盖 PRD P0 主流程、失败和降级。

## T7.2 性能

验证：

- 14 日；
- 100 Place；
- 500 Item；
- 拖拽；
- Selector；
- Autosave；
- 地图资源。

## T7.3 无障碍

- 键盘；
- 焦点；
- Dialog/Popover；
- 非颜色状态；
- 触控目标；
- reduced motion；
- 地图文本替代。

## T7.4 隐私与安全

- Provider 披露；
- 安全新窗口；
- 导入数据不执行；
- Key 不进文件；
- 数据本地说明；
- YAML 和文件规模限制。

## T7.5 GitHub 发布

- README 首屏；
- GIF/视频；
- Live Demo；
- Schema；
- 提示词；
- 示例；
- CONTRIBUTING；
- LICENSE；
- good first issue；
- GitHub Pages。

---

## 13. 跨任务测试矩阵

| 能力 | Unit | Component | E2E |
|---|---:|---:|---:|
| Schema | 必须 | — | 导入覆盖 |
| Migration | 必须 | — | 旧文件导入 |
| Import Preview | 必须 | 必须 | 必须 |
| Issue | 必须 | 必须 | 必须 |
| Domain Mapper | 必须 | — | 往返覆盖 |
| Commands | 必须 | 部分 | 必须 |
| Undo/Redo | 必须 | 必须 | 必须 |
| Budget | 必须 | 必须 | 必须 |
| Candidate | 必须 | 必须 | 必须 |
| Storage | 必须 | — | 必须 |
| Export | 必须 | 必须 | 必须 |
| Provider contract | 必须 | — | Fake Provider |
| Map/Plan sync | selector 测试 | 必须 | 必须 |
| Provider failure | 必须 | 必须 | 必须 |

---

## 14. Pull Request 完成标准

每个任务 PR 必须包含：

1. 变更范围；
2. 不在范围内的内容；
3. 关键决策；
4. 自动测试；
5. 手工验证步骤；
6. 风险和后续；
7. 文档变更；
8. 不得出现无关重构。

所有 PR 必须通过：

```bash
pnpm check
```

涉及 Studio 用户流程时还需：

```bash
pnpm test:e2e
```

---

## 15. Codex 工作规则

Codex 必须：

- 一次只执行当前提示词对应里程碑；
- 先阅读 PRD、技术报告、架构和开发计划；
- 不重新定义产品；
- 不自行引入业务后端；
- 不提前实现 P1；
- 不直接耦合地图供应商；
- 不让 Provider 覆盖人工值；
- 不把 UI 状态写入 Schema；
- 不删除未知 extensions；
- 先写或更新测试，再声明完成；
- 运行完整检查；
- 报告未完成项和证据；
- 遇到文档冲突时停止扩展范围，只记录阻塞项。

Codex 不得：

- 仅为“看起来有进展”创建假 UI；
- 将示例硬编码成唯一业务路径；
- 省略 fatal/recovered/conformant 状态；
- 让导入直接覆盖当前工作区；
- 使用公共 OSM 瓦片作为正式默认服务；
- 把 Provider SDK 对象放进 Redux、Domain 或标准文件；
- 以 `any` 逃避核心类型设计；
- 关闭 Ajv strict mode；
- 为降低测试难度修改产品规则。

---

## 16. 编码启动门禁

当前状态：

- [x] PRD v0.2 Architecture Ready；
- [x] 技术调研与选型；
- [x] 系统架构；
- [x] Schema 1.1.0 草案和示例校验；
- [x] P0 里程碑与任务拆分；
- [x] 自动测试矩阵；
- [x] Live Provider 进入时点决定；
- [x] Codex 开工提示词；
- [x] 分阶段执行提示词。

结论：

> **SlothTrip 现在可以切换 Codex 开始实际编码。**

第一轮仅执行 M0。M0 通过人工审查和 CI 后，再发送 M1 提示词。
