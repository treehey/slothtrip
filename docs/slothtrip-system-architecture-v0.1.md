# SlothTrip 系统架构设计 v0.1

> 状态：Frozen for P0 / Ready for M0  
> 日期：2026-08-01  
> 输入：SlothTrip Studio PRD v0.2 — Architecture Ready、SlothTrip 技术调研与选型报告 v0.1、TripSpec Schema 1.1.0  
> 架构目标版本：TripSpec Schema 1.1.0  
> 下一阶段：M0 仓库与契约

---

## 1. 架构目标

本架构需要保证 SlothTrip Studio 在没有账号、业务后端、云同步、内置 AI 和实时地图服务的情况下，仍能完成：

```text
导入 → 校验 → 查看 → 编辑 → 本地保存 → 导出 → 重新导入
```

同时为 P1 的语义 Diff、方案比较、本地版本历史和手机只读导出保留明确扩展位置。

核心约束：

1. TripSpec Schema 是标准持久化文件的唯一产品契约；
2. Studio 工作区模型不得直接等同于文件 JSON；
3. 地图服务是可增强能力，不是核心编辑闭环的前置条件；
4. 导入预览与正式工作区必须隔离；
5. 人工值不得被地图或 AI 静默覆盖；
6. Undo/Redo、自动保存、快照和文件 revision 必须分层；
7. 所有核心业务规则应能脱离 DOM、地图 SDK 和 IndexedDB 进行测试；
8. P0 不建设业务后端。

---

## 2. 已冻结的技术决策

| 领域        | 决策                                                          |
| ----------- | ------------------------------------------------------------- |
| 应用框架    | React 19 + TypeScript + Vite                                  |
| 仓库        | pnpm workspace                                                |
| UI 基础     | React Aria Components + Tailwind CSS + TripSpec Design Tokens |
| 拖拽        | dnd-kit                                                       |
| 状态管理    | Redux Toolkit                                                 |
| 不可变变更  | Immer patches / inverse patches                               |
| Schema 校验 | Ajv 2020 strict mode                                          |
| YAML        | `yaml` 的 `parseDocument`                                     |
| 本地数据库  | IndexedDB + Dexie                                             |
| 地图演示    | MapLibre GL JS + PMTiles + 预计算路线                         |
| 实时地图    | Provider Adapter，供应商按能力接入                            |
| 单元测试    | Vitest                                                        |
| UI 测试     | React Testing Library                                         |
| E2E         | Playwright                                                    |
| 部署        | GitHub Pages                                                  |
| 后端        | P0 无业务后端                                                 |

---

## 3. 系统上下文

```mermaid
flowchart LR
    User["规划者"] --> Studio["SlothTrip Studio"]
    AI["任意外部 AI"] -->|"TripSpec JSON / YAML"| Studio
    Studio -->|"标准 TripSpec JSON"| AI
    Studio --> Files["本地文件系统"]
    Studio --> IDB["浏览器 IndexedDB"]
    Studio -.可选.-> Map["第三方地图 / 地点 / 路线服务"]
    Studio --> Demo["GitHub Pages 静态资源"]
    User --> Chat["微信 / QQ / 网盘等"]
    Files --> Chat
```

系统不保存用户账号，也不把标准行程上传到 SlothTrip 服务器。

第三方地图能力可能接收完成地点搜索或路线计算所需的名称、地址和坐标，但这与标准文件、本地草稿和业务后端分离。

---

## 4. 部署架构

### 4.1 默认部署

```text
GitHub Pages
├── Studio 静态应用
├── TripSpec Schema
├── AI prompts
├── 示例行程
├── 示例区域 PMTiles
├── 自托管字体 / sprites
└── 示例预计算路线
```

默认部署不依赖：

- Node.js 服务；
- 数据库服务；
- 用户登录；
- 用户 API Key；
- SlothTrip 自有业务 API。

### 4.2 可选实时 Provider

实时 Provider 在浏览器中按配置和能力加载。

```text
Studio
  ├── Static Provider（始终存在）
  ├── Schematic Coordinate Surface（降级）
  └── Live Provider Bundle（可选）
       ├── Map Surface
       ├── Place Search
       ├── Geocoding
       └── Route Calculation
```

任意实时 Provider 加载失败时，系统切换到降级模式，不得使工作区不可用。

---

## 5. 总体逻辑架构

```mermaid
flowchart TD
    File["TripSpec 文件"] --> Import["Import Pipeline"]
    Import --> Preview["隔离导入预览"]
    Preview -->|用户确认| Domain["Canonical Workspace Domain"]
    Domain --> Commands["Command / Undo-Redo"]
    Commands --> Domain
    Domain --> Selectors["Derived Selectors"]
    Selectors --> MapView["Map Mode"]
    Selectors --> PlanView["Plan Mode"]
    Provider["Provider Layer"] --> Suggestions["地点 / 路线建议"]
    Suggestions -->|用户应用| Commands
    Domain --> Storage["Dexie Storage"]
    Domain --> Export["Export Pipeline"]
    Export --> Output["标准 TripSpec JSON"]
```

架构采用四条明确边界：

1. **文件边界**：外部 DTO；
2. **领域边界**：规范化工作区；
3. **交互边界**：命令与状态；
4. **供应商边界**：Provider 建议。

---

## 6. 物理模块与依赖方向

### 6.1 P0 仓库结构

```text
slothtrip/
├── apps/
│   └── studio/
├── packages/
│   ├── schema/
│   ├── core/
│   ├── importer/
│   ├── map-provider/
│   ├── storage/
│   ├── prompts/
│   └── test-fixtures/
├── examples/
├── docs/
└── tooling/
```

### 6.2 模块职责

#### `@slothtrip/schema`

负责：

- JSON Schema；
- Schema 版本常量；
- 外部 DTO TypeScript 类型；
- Schema migration；
- Ajv validator 创建；
- 标准示例最小数据。

不得依赖 React、Redux、Dexie 或地图 SDK。

#### `@slothtrip/core`

负责：

- 规范化领域模型；
- 实体关系和不变量；
- Issue 模型；
- 业务语义校验；
- 预算汇总；
- 时间排序；
- 候选关系；
- 交通段派生；
- 领域命令；
- Undo/Redo patches；
- 导出映射；
- 纯函数 selectors。

不得依赖 React、Dexie 或具体地图 SDK。

#### `@slothtrip/importer`

负责：

- 文件读取后的文本解析；
- JSON/YAML 识别；
- 安全限制；
- Schema 校验；
- 容错标准化；
- 业务语义校验编排；
- repair actions；
- 隔离导入结果。

依赖 `schema` 和 `core`。

#### `@slothtrip/map-provider`

负责：

- Provider contracts；
- Provider registry；
- 坐标系声明；
- Static Provider；
- Fake Provider；
- Provider suggestion 类型；
- 供应商适配器的公共测试套件。

具体供应商 SDK 必须在独立子入口或独立包中延迟加载。

#### `@slothtrip/storage`

负责：

- Dexie 数据库；
- Workspace 持久化；
- Import Preview；
- Snapshot；
- Provider Cache；
- Settings；
- 事务性提交；
- 存储迁移。

依赖 `core`，不得依赖 React。

#### `@slothtrip/prompts`

负责：

- 与 Schema 版本绑定的中英文首次生成提示词；
- 导入错误修复提示词；
- README 与 Studio 共用的提示词源；
- Prompt metadata。

#### `@slothtrip/test-fixtures`

负责：

- 有效文件；
- 可恢复文件；
- 致命错误文件；
- 引用错误；
- 重复 ID；
- 未知 extensions；
- 超大和异常 YAML；
- Provider 固定结果。

### 6.3 依赖图

```mermaid
flowchart BT
    Schema["schema"]
    Core["core"]
    Importer["importer"]
    Provider["map-provider"]
    Storage["storage"]
    Prompts["prompts"]
    Studio["apps/studio"]
    Fixtures["test-fixtures"]

    Core --> Schema
    Importer --> Schema
    Importer --> Core
    Provider --> Core
    Storage --> Core
    Studio --> Schema
    Studio --> Core
    Studio --> Importer
    Studio --> Provider
    Studio --> Storage
    Studio --> Prompts
    Fixtures --> Schema
    Fixtures --> Core
```

禁止形成：

- `core → studio`；
- `core → Dexie`；
- `core → Map SDK`；
- `schema → core`；
- Provider SDK 对象进入标准 DTO 或领域实体。

---

## 7. 双模型架构

### 7.1 外部标准文件模型

`TripSpecDocument` 是用户可携带的标准文件，保持：

- 人类和 AI 可生成；
- Schema 可校验；
- 可传输；
- 可版本迁移；
- 扩展字段可无损往返。

### 7.2 工作区领域模型

Studio 导入后转换为规范化 `WorkspaceDocument`：

```ts
interface WorkspaceDocument {
  meta: WorkspaceMeta;
  trip: TripEntity;
  travelersById: Record<string, TravelerEntity>;
  placesById: Record<string, PlaceEntity>;
  daysById: Record<string, DayEntity>;
  dayOrder: string[];
  itemsById: Record<string, ItineraryItemEntity>;
  itemOrderByDayId: Record<string, string[]>;
  transportSegmentsById: Record<string, TransportSegmentEntity>;
  candidatesById: Record<string, CandidateEntity>;
  alternativeGroupsById: Record<string, AlternativeGroupEntity>;
  expensesById: Record<string, ExpenseEntity>;
  rootExtensions: Record<string, unknown>;
}
```

工作区模型可以为交互效率增加索引，但这些索引不直接写回标准文件。

### 7.3 为什么不能直接编辑原始 JSON

直接编辑嵌套 JSON 会造成：

- 跨日移动需要深层数组操作；
- 地图和日程难以共享实体；
- 引用校验复杂；
- Undo patch 过大；
- 候选关系易丢失；
- Provider 数据容易污染文件；
- UI 状态容易被误写入标准文件。

因此导入和导出必须经过显式 Mapper。

---

## 8. 领域语义冻结

## 8.1 稳定 ID

规则：

1. 标准文件中的稳定 ID 是对象身份；
2. 工作区不得因排序、跨日移动、字段编辑而更改 ID；
3. 从候选项创建正式项目时，正式项目获得新的 `item.id`；
4. 原候选 ID 通过 `origin_candidate_id` 保留；
5. Provider 不得生成或替换领域稳定 ID；
6. 模糊匹配只用于 P1 AI Diff，不作为 P0 导入身份规则。

---

## 8.2 坐标与坐标系

Schema 1.1.0 增加：

```json
{
  "latitude": 23.6816,
  "longitude": 113.1056,
  "crs": "WGS84",
  "source": "manual",
  "locked": false
}
```

`crs`：

- `WGS84`
- `GCJ02`
- `BD09`
- `UNKNOWN`

`source`：

- `ai`
- `provider`
- `manual`
- `imported`
- `unknown`

规则：

- 缺少 `crs` 的旧文件标准化为 `UNKNOWN`；
- `UNKNOWN` 坐标不得自动用于高风险路线计算；
- Provider 结果必须声明坐标系；
- 转换结果必须记录来源 Provider；
- 人工锁定坐标不能被自动匹配覆盖；
- Provider 原生对象和转换缓存不进入标准文件。

---

## 8.3 地点确认来源

Place 增加产品级语义：

```text
match_status:
  confirmed
  auto_matched
  needs_confirmation
  unmatched

match_source:
  manual
  provider
  ai
  imported
  unknown
```

规则：

- `confirmed + manual` 表示用户确认；
- `auto_matched + provider` 表示供应商自动匹配；
- 自动匹配不能伪装成人工确认；
- 用户选择候选 POI 后，通过 `ConfirmPlaceMatch` 命令变为人工确认；
- Provider 重新搜索只产生建议。

---

## 8.4 候选项与正式日程关系

Schema 1.1.0 增加：

```text
CandidateItem.state:
  available
  scheduled
  excluded

CandidateItem.scheduled_item_id
ItineraryItem.origin_candidate_id
```

### 加入日程

`ScheduleCandidate` 命令：

1. 保留 CandidateEntity；
2. 新建 ItineraryItem；
3. `item.origin_candidate_id = candidate.id`；
4. `candidate.state = scheduled`；
5. `candidate.scheduled_item_id = item.id`；
6. 候选不再出现在“可加入”列表中。

### 退回候选池

`ReturnItemToCandidatePool` 命令：

1. 若存在 `origin_candidate_id`，恢复原 CandidateEntity 为 `available`；
2. 清空 `scheduled_item_id`；
3. 删除正式 Item；
4. 保留来源、标签、备注和候选身份。

### 普通正式项目退回

没有 `origin_candidate_id` 时：

1. 创建新的 CandidateEntity；
2. 使用新的 candidate ID；
3. 从 Item 映射可共享字段；
4. 删除正式 Item。

### 约束

- 一个候选 P0 同时只能对应一个正式项目；
- 同一候选需要多日重复时，应复制为新候选；
- `scheduled_item_id` 和 `origin_candidate_id` 必须双向一致；
- 不一致属于业务语义错误。

---

## 8.5 跨午夜

Schema 1.1.0 为 TimeSpec 增加：

```json
{
  "precision": "range",
  "start": "22:30",
  "end": "01:00",
  "end_day_offset": 1
}
```

规则：

- `end_day_offset` 默认 `0`；
- P0 支持 `0` 和 `1`；
- 未显式提供偏移时，不通过 `end < start` 猜测跨午夜；
- `end < start` 且偏移为 0 时产生必须确认 Issue；
- 项目仍归属于开始日期；
- 地图和预算按开始日期展示；
- P2 可扩展多日活动；
- 不要求把跨午夜项目拆成两个 Item。

---

## 8.6 交通段

### 文件层

保持 Schema 的：

```text
days[].items[].transport_from_previous
```

这样外部 AI 容易生成，也保持文件结构清晰。

### 领域层

导入后转换为独立 `TransportSegmentEntity`：

```ts
interface TransportSegmentEntity {
  id: string; // `segment_before:${destinationItemId}`
  dayId: string;
  destinationItemId: string;
  fromPlaceId?: string;
  toPlaceId?: string;
  mode: TransportMode;
  durationMinutes?: number;
  distanceKm?: number;
  origin: ValueOrigin;
  locked: boolean;
  status: RouteStatus;
  providerId?: string;
  calculatedAt?: string;
  note?: string;
  extensions: Record<string, unknown>;
}
```

规则：

- 交通段语义上属于后一个项目；
- ID 根据 destination item 稳定派生；
- 第一项目可从 `day.start_place_id` 出发；
- 排序后端点变化时，交通段标记为 `stale`；
- Provider 计算只创建 RouteSuggestion；
- 用户应用建议后才更新交通段；
- 人工锁定段不被自动清除；
- 导出时再嵌套回后一个项目。

路线 geometry 属于 Provider Cache 或派生状态，不进入 P0 标准文件。

---

## 8.7 值来源与覆盖优先级

对可被 Provider 更新的值使用：

```ts
type ValueOrigin = "manual_locked" | "manual" | "provider" | "ai" | "imported_unknown";
```

优先级：

```text
人工锁定值 > 人工值 > 地图计算值 > AI 原始估算 > 来源未知
```

实现规则：

1. Provider 调用返回 Suggestion，不直接写领域实体；
2. 用户点击应用后才执行领域命令；
3. 人工编辑后 origin 变为 `manual`；
4. 用户锁定后 origin 变为 `manual_locked`；
5. 解锁不会恢复旧值，只改变后续覆盖权限；
6. 普通 Provider 建议不得自动覆盖 `manual`；
7. `manual_locked` 的改变必须再次确认；
8. 工作区可保留未应用建议，但标准文件只保存当前选中值及来源元数据；
9. 被替换的旧值通过 Undo/Redo 或 Snapshot 恢复，不在标准文件中维护完整候选历史。

该优先级主要用于：

- 坐标；
- 地址匹配；
- 交通时长；
- 距离；
- 交通方式建议；
- Provider 可计算的费用建议。

Provider 不负责改写用户标题、来源、备注、预约和保护状态。

---

## 8.8 Extensions 无损往返

规则：

- 所有支持 `extensions` 的对象在领域实体中保留原始对象；
- 未识别 extension 不解析、不重命名、不删除；
- Studio 只允许已注册 extension editor 修改对应命名空间；
- 导出时按原对象写回；
- extension 中不可序列化或不符合 JSON 的值在导入阶段报错；
- UI 状态不得借用 `extensions` 偷渡进标准文件。

---

## 8.9 文件 revision 与历史分层

### Undo/Redo

- 当前浏览器会话；
- 细粒度命令；
- 不写入标准文件；
- 页面重新加载后清空；
- 默认最多 100 条命令，超出时移除最旧记录；
- 架构实现允许后续增加内存预算限制。

### Autosave

- 当前 Workspace 最新恢复点；
- 在 Dexie 中覆盖保存；
- 不增加文件 revision；
- 不对用户表现为版本历史。

### Snapshot

用于：

- 导入确认前；
- 批量操作前；
- P1 AI 合并前后；
- 恢复旧版本前。

Snapshot 有独立 ID，不改变文件 revision。

### 标准文件 revision

- 表示用户可携带文件的持久化修订；
- 导入后保留原 revision；
- 普通工作区编辑只标记 dirty；
- 用户成功导出一个发生变化的标准文件时 `revision + 1`；
- 导出同时更新 `updated_at`；
- 未变化导出可保持 revision；
- Snapshot 和 Autosave 不修改 revision。

---

## 9. 导入架构

## 9.1 导入状态机

```mermaid
stateDiagram-v2
    [*] --> Reading
    Reading --> ParseFailed
    Reading --> Parsed
    Parsed --> SchemaChecking
    SchemaChecking --> Blocked
    SchemaChecking --> Normalizing
    Normalizing --> SemanticChecking
    SemanticChecking --> PreviewConformant
    SemanticChecking --> PreviewRecovered
    SemanticChecking --> Blocked
    PreviewConformant --> Committing
    PreviewRecovered --> AwaitingConfirmation
    AwaitingConfirmation --> Committing
    Committing --> Committed
    Committing --> CommitFailed
```

### 状态含义

- `blocked`：不能写入正式工作区；
- `recovered`：存在自动修复或必须确认问题；
- `conformant`：Schema 与业务语义通过；
- `committed`：用户确认且事务写入成功。

---

## 9.2 Import Pipeline API

```ts
interface ImportRequest {
  fileName: string;
  mediaType?: string;
  bytes: Uint8Array;
}

interface ImportPreview {
  id: string;
  source: ImportSourceMeta;
  status: "blocked" | "recovered" | "conformant";
  detectedFormat?: "json" | "yaml";
  schemaVersion?: string;
  originalDocument?: unknown;
  normalizedCandidate?: WorkspaceDocument;
  issues: TripIssue[];
  repairs: RepairAction[];
  summary: ImportSummary;
}

interface ImportPipeline {
  run(request: ImportRequest): Promise<ImportPreview>;
}
```

提交接口：

```ts
interface ImportCommitDecision {
  previewId: string;
  acceptedRepairIds: string[];
  confirmedIssueIds: string[];
}

interface WorkspaceRepository {
  commitImport(decision: ImportCommitDecision): Promise<WorkspaceRecord>;
}
```

---

## 9.3 分阶段职责

### 1. 文件与安全检查

- 文件大小；
- 文本编码；
- YAML alias；
- 根层级；
- 总对象数量；
- 字符串长度。

### 2. 语法解析

JSON 和 YAML 解析错误转换为带行列信息的 Issue。

### 3. Schema 校验

Ajv errors 转换为统一 Issue，不直接用于 UI 文案。

### 4. 容错标准化

允许：

- 默认空数组；
- 缺失可选状态的默认值；
- 1.0.0 到 1.1.0 migration；
- 旧字段兼容映射；
- `geo.crs` 缺失改为 `UNKNOWN`。

不得静默处理：

- 重复 ID；
- 无效引用；
- 自动选择歧义地点；
- 删除未知字段；
- 改写稳定 ID。

### 5. 业务语义校验

检查：

- ID 全局唯一；
- 引用完整；
- 日期范围；
- 候选双向关系；
- 交通段端点；
- 跨午夜；
- 预算单位；
- 扩展字段；
- 地图匹配状态。

### 6. 隔离预览

Preview 存入 `importPreviews`（逻辑名称 `import_previews`），不得写入当前 Workspace。

### 7. 原子提交

同一 Dexie transaction 中：

1. 为旧 Workspace 建 Snapshot；
2. 写入新 Workspace；
3. 标记 Preview committed；
4. 更新最近工作区设置。

任一步失败都回滚。

---

## 9.4 安全上限

P0 硬限制：

| 项目            |            上限 |
| --------------- | --------------: |
| 单文件大小      |          10 MiB |
| YAML alias      |              50 |
| 对象嵌套深度    |              64 |
| Days            |             100 |
| Places          |           1,000 |
| Itinerary Items |           5,000 |
| Candidate Items |           2,000 |
| Sources         |          10,000 |
| 单字符串        |    100,000 字符 |
| 根级未知字段    | Schema 规则决定 |

性能目标仍按普通 3—14 日、100 个以内地点优化。

超过硬限制属于致命错误。

---

## 10. Issue 架构

```ts
type IssueSeverity = "fatal" | "error" | "warning" | "info";
type IssueStatus = "open" | "ignored" | "resolved";

interface TripIssue {
  id: string;
  fingerprint: string;
  code: string;
  severity: IssueSeverity;
  status: IssueStatus;
  stage:
    | "parse"
    | "schema"
    | "normalize"
    | "semantic"
    | "place"
    | "route"
    | "budget"
    | "provider"
    | "merge";
  messageKey: string;
  params?: Record<string, string | number>;
  documentPath?: string;
  dayId?: string;
  itemId?: string;
  placeId?: string;
  suggestedAction?: IssueAction;
  repairId?: string;
}
```

规则：

- Issue 文案在 Studio 国际化层生成；
- Core 只输出 `messageKey + params`；
- 导入摘要和问题中心使用同一 Issue 数据源；
- resolved 问题在重新校验后消失；
- ignored 状态按 fingerprint 保存到本地 Workspace metadata；
- ignored 状态不写入标准 TripSpec 文件；
- Fatal 永远不能忽略后提交；
- Schema 不合规和无效引用阻止标准文件导出；
- 坐标、预算和路线缺失通常是 warning，不阻止导出。

---

## 11. 工作区命令与 Undo/Redo

## 11.1 命令模型

```ts
type WorkspaceCommand =
  | ReorderItemCommand
  | MoveItemToDayCommand
  | UpdateItemFieldCommand
  | ScheduleCandidateCommand
  | ReturnItemToCandidatePoolCommand
  | ConfirmPlaceMatchCommand
  | ApplyRouteSuggestionCommand
  | SetManualTransportCommand
  | LockValueCommand
  | UnlockValueCommand;
```

执行流程：

```text
UI Intent
→ Command Factory
→ Precondition Validation
→ Immer produceWithPatches
→ Apply State
→ Record patches / inverse patches
→ Recompute selectors
→ Schedule autosave
```

### CommandResult

```ts
interface CommandResult {
  commandId: string;
  applied: boolean;
  patches: Patch[];
  inversePatches: Patch[];
  affectedEntityIds: string[];
  generatedIssues: TripIssue[];
}
```

### 不作为普通命令的操作

- 整份文件导入；
- 恢复 Snapshot；
- P1 AI 批量合并；
- 清空工作区。

这些操作使用 Snapshot 和原子替换。

---

## 11.2 Undo/Redo 恢复范围

至少覆盖：

- 同日排序；
- 跨日移动；
- 字段修改；
- 候选加入；
- 候选退出；
- 地点确认；
- 应用路线建议；
- 人工交通修改。

Undo 后：

- 权威领域状态恢复；
- 预算 selector 自动恢复；
- 路线端点重新派生；
- 旧 Provider geometry 不保证保留；
- 若缓存仍有效可重新显示；
- Issue 重新计算。

---

## 12. Redux 状态设计

```ts
interface RootState {
  workspace: WorkspaceState;
  selection: SelectionState;
  issues: IssueState;
  importPreview: ImportPreviewState;
  provider: ProviderState;
  history: HistoryState;
  settings: SettingsState;
}
```

### `workspace`

保存当前规范化权威领域数据和 dirty 状态。

### `selection`

保存：

- 当前模式；
- 当前日期；
- 当前项目；
- 当前地点；
- 打开的详情面板。

### `issues`

保存当前计算问题和 ignored fingerprints。

### `importPreview`

保存当前预览 ID、处理阶段、用户确认决策。

### `provider`

保存：

- Provider 状态；
- 当前请求；
- 建议摘要；
- capability；
- 降级原因。

不保存地图 SDK 实例。

### `history`

保存当前会话 patches / inverse patches。

### `settings`

保存：

- 最近模式；
- 地图偏好；
- 动画减少；
- Provider 配置引用。

地图视口可以保存在 UI state 或地图组件内部，但不进入标准文件和 Undo 历史。

---

## 13. 派生状态

以下数据不作为第二份权威状态长期存储：

- 每日预算汇总；
- 总预算和人均；
- 日程排序结果；
- 交通段端点；
- 缺失预算；
- 路线 stale 状态；
- 地图 marker 列表；
- 问题分组；
- 当前日期路线；
- 候选点与路线距离摘要。

优先使用 memoized selectors。

昂贵 Provider 结果使用 Dexie Provider Cache，但仍不是标准领域权威值，应用后才变成领域数据。

---

## 14. Provider 架构

## 14.1 接口拆分

不使用一个巨大的 `MapProvider` 包揽全部能力。

```ts
interface MapSurfaceAdapter {
  id: string;
  mount(container: HTMLElement, options: MapSurfaceOptions): Promise<void>;
  render(model: MapRenderModel): Promise<void>;
  focus(target: MapFocusTarget): Promise<void>;
  destroy(): Promise<void>;
}

interface PlaceSearchAdapter {
  search(request: PlaceSearchRequest): Promise<PlaceSuggestion[]>;
}

interface GeocodingAdapter {
  geocode(request: GeocodeRequest): Promise<PlaceSuggestion[]>;
  reverseGeocode(request: ReverseGeocodeRequest): Promise<AddressSuggestion>;
}

interface RouteCalculationAdapter {
  calculate(request: RouteRequest): Promise<RouteSuggestion>;
}
```

### Provider Bundle

```ts
interface ProviderBundle {
  id: string;
  capabilities: ProviderCapabilities;
  mapSurface?: MapSurfaceAdapter;
  placeSearch?: PlaceSearchAdapter;
  geocoding?: GeocodingAdapter;
  routing?: RouteCalculationAdapter;
}
```

---

## 14.2 P0 实现

### Static Bundle

- MapLibre Static Surface；
- 清远 PMTiles；
- 示例预计算路线；
- 无在线搜索；
- 无实时路线。

### Coordinate Surface

- 没有可用底图时使用；
- 按真实经纬度投影显示点和连线；
- 不显示虚构道路和 POI；
- 仍可判断相对方向和折返；
- `UNKNOWN` CRS 不进行精确叠加。

### Fake Bundle

用于单元测试、Storybook/组件开发和 Playwright。

### Live Bundle

具体供应商 Adapter 通过动态 import 加载，失败不影响 Static Bundle。

---

## 14.3 RouteSuggestion

```ts
interface RouteSuggestion {
  id: string;
  providerId: string;
  requestFingerprint: string;
  from: Coordinate;
  to: Coordinate;
  mode: TransportMode;
  durationMinutes?: number;
  distanceKm?: number;
  geometry?: GeoJsonLineString;
  calculatedAt: string;
  expiresAt?: string;
  issues: TripIssue[];
}
```

应用规则：

- Suggestion 默认只显示预览；
- 用户确认后执行 `ApplyRouteSuggestion`；
- geometry 保留在 Provider Cache；
- 标准文件保存选中的时间、距离、来源和状态；
- Provider cache 清除后仍保留已选数值。

---

## 15. 本地存储架构

## 15.1 Dexie 表

```text
workspaces
snapshots
importPreviews
providerCache
settings
```

实现映射：`import_previews` 与 `provider_cache` 是逻辑/文档名称；Dexie object store 的实际 camelCase 名称分别为 `importPreviews` 与 `providerCache`。

### `workspaces`

```ts
interface WorkspaceRecord {
  id: string;
  documentId: string;
  schemaVersion: string;
  baseRevision: number;
  dirty: boolean;
  updatedAt: string;
  domain: WorkspaceDocument;
  ignoredIssueFingerprints: string[];
}
```

### `snapshots`

```ts
interface SnapshotRecord {
  id: string;
  workspaceId: string;
  kind:
    | "before_import"
    | "before_bulk_change"
    | "before_restore"
    | "before_merge"
    | "after_merge"
    | "manual";
  createdAt: string;
  label?: string;
  domain: WorkspaceDocument;
}
```

### `importPreviews`（逻辑名称：`import_previews`）

保存：

- 原始来源 metadata；
- 限制大小的原始文本；
- normalized candidate；
- issues；
- repairs；
- 状态；
- 过期时间。

### `providerCache`（逻辑名称：`provider_cache`）

使用数据库强制的唯一复合身份：

```text
[providerId + requestFingerprint]
```

并保存 `expiresAt`。过期读取的判断和删除必须在同一 transaction 中完成。

### `settings`

键值配置，不包含标准行程正文。

---

## 15.2 Autosave

规则：

- 成功领域命令后 debounce 保存；
- 默认 750 ms；
- `visibilitychange` 和 `pagehide` 时尝试 flush；
- 保存失败产生本地存储 Issue；
- Autosave 不进入 Undo 历史；
- Autosave 不增加 revision；
- 用户仍需被提示导出标准文件。

---

## 16. 导出架构

```text
Workspace Domain
→ Export Mapper
→ TripSpec DTO
→ Schema Validation
→ Semantic Validation
→ Revision Policy
→ JSON Serialization
→ Blob Download / File Handle Write
```

### Export API

```ts
interface ExportRequest {
  workspaceId: string;
  format: "json";
  target: "download" | "file_handle";
}

interface ExportResult {
  document: TripSpecDocument;
  fileName: string;
  bytes: Uint8Array;
  revision: number;
  warnings: TripIssue[];
}
```

P0 标准导出只冻结 JSON。YAML 导入继续支持，YAML 导出可在 P0 后段或 P1 增加。

### 导出阻断

阻止导出标准文件：

- Schema 错误；
- 重复 ID；
- 无效引用；
- 候选关系损坏；
- 不可序列化 extension；
- 不支持的 Schema 版本。

允许带警告导出：

- 缺少坐标；
- 缺少预算；
- 路线未校验；
- 地点待确认；
- 时间不精确。

导出成功后：

- 保存新的 base revision；
- dirty 设为 false；
- Autosave 当前工作区；
- 不自动创建“新文件导入”语义。

---

## 17. 关键数据流

## 17.1 首次导入

```mermaid
sequenceDiagram
    participant U as User
    participant UI as Studio
    participant I as Importer
    participant P as Import Preview
    participant S as Storage
    participant W as Workspace

    U->>UI: 选择 JSON / YAML
    UI->>I: ImportRequest
    I->>I: 解析、Schema、标准化、语义校验
    I-->>UI: ImportPreview
    UI->>P: 展示摘要和 Issue
    U->>UI: 确认修复
    UI->>S: commitImport
    S->>S: Snapshot + Workspace transaction
    S-->>W: Workspace ready
```

## 17.2 普通编辑

```mermaid
sequenceDiagram
    participant U as User
    participant UI as View
    participant C as Command Executor
    participant R as Redux
    participant H as History
    participant S as Autosave

    U->>UI: 拖动项目
    UI->>C: MoveItemToDay
    C->>C: 校验前置条件
    C->>R: patches
    C->>H: inverse patches
    R-->>UI: selectors 更新
    R->>S: debounce save
```

## 17.3 地图重新计算

```mermaid
sequenceDiagram
    participant U as User
    participant UI as Map View
    participant P as Provider
    participant C as Cache
    participant D as Domain Command

    U->>UI: 请求计算路线
    UI->>C: 查询缓存
    alt 缓存命中
      C-->>UI: RouteSuggestion
    else 未命中
      UI->>P: calculate
      P-->>UI: RouteSuggestion
      UI->>C: 保存缓存
    end
    UI-->>U: 预览建议
    U->>UI: 应用
    UI->>D: ApplyRouteSuggestion
```

## 17.4 导出

```mermaid
sequenceDiagram
    participant U as User
    participant E as Exporter
    participant V as Validators
    participant F as File
    participant S as Storage

    U->>E: 导出 JSON
    E->>E: Domain → DTO
    E->>V: Schema + semantic
    V-->>E: pass / issues
    E->>E: revision policy
    E->>F: download / write
    E->>S: 更新 base revision 和 dirty
```

---

## 18. UI 架构边界

### Map Mode 与 Plan Mode

两种模式读取同一 Workspace selectors，不能维护两份日程状态。

共享：

- 当前日期；
- 当前选中项；
- 项目顺序；
- 候选状态；
- 路线建议；
- Issue；
- Undo/Redo。

Map Mode 专注：

- 地点和路线；
- 候选空间关系；
- 路线问题；
- 轻量时间轨道。

Plan Mode 专注：

- 时间；
- 交通；
- 预算；
- 来源；
- 预约；
- 详细字段。

模式切换只改变 `selection.mode`，不复制或重新载入 Workspace。

---

## 19. 失败与降级

### 地图失败

- 显示 Coordinate Surface 或无地图状态；
- 日程、预算、候选、来源、导出继续；
- 添加 `MAP_PROVIDER_UNAVAILABLE`；
- 不清空原路线数据。

### IndexedDB 失败

- 工作区保持内存可编辑；
- 显示无法自动保存；
- 强提示立即导出；
- 禁止声称已保存。

### Provider 配额或网络失败

- 保留原始值；
- Suggestion 标记失败；
- 不改变领域状态；
- 可重试或切换 Provider。

### 导入失败

- 当前 Workspace 完全不变；
- Preview 保留错误；
- 提供复制修复提示词。

### 导出失败

- 不更新 revision；
- dirty 保持 true；
- 用户可修复 Issue 后重试。

---

## 20. 隐私与安全

1. 标准行程和 Workspace 默认不发送到 SlothTrip 服务端；
2. Provider 请求只发送完成当前操作所需的数据；
3. UI 需要在首次启用在线 Provider 时说明第三方数据传输；
4. API Key、AK、Provider 配置不得写入 TripSpec 文件；
5. 外部 URL 不自动抓取正文；
6. 来源链接使用安全新窗口策略；
7. YAML alias、文件大小和对象数量受限；
8. 不执行导入文件中的脚本、HTML 或表达式；
9. 只将导入数据视为数据；
10. P1 自包含 HTML 导出必须对用户文本进行转义。

---

## 21. 性能设计

P0 优化目标：

- 3—14 日；
- 100 个以内地点；
- 500 个以内行程项目；
- 单次普通命令在主线程快速完成；
- 地图重算异步；
- 预算和问题使用 memoized selector；
- 拖拽过程中不持续写 IndexedDB；
- 大 geometry 不进入 Redux Undo 历史；
- Provider SDK 延迟加载；
- 示例地图资源按区域裁剪。

当对象接近硬上限时可以进入 degraded mode，但不得浏览器崩溃或污染现有 Workspace。

---

## 22. 测试架构

### 22.1 Contract Tests

每个 Provider Adapter 必须通过统一测试：

- capability；
- 坐标系；
- 成功；
- 空结果；
- 配额；
- 网络失败；
- 取消；
- 超时；
- 不泄漏 SDK 对象。

### 22.2 Round-trip Tests

必须验证：

```text
TripSpec JSON
→ Import
→ Domain
→ Export
→ TripSpec JSON
```

保持：

- 稳定 ID；
- 来源；
- 备注；
- 预算；
- 预约；
- protection；
- extensions；
- 候选关系；
- 坐标系。

### 22.3 Migration Tests

验证：

- 1.0.0 → 1.1.0；
- 缺失 CRS → UNKNOWN；
- 老候选项默认 available；
- 新字段导出；
- 未知 extension 保留。

### 22.4 Command Tests

每条命令测试：

- 前置条件；
- 正向状态；
- inverse patch；
- Issue；
- 预算和引用不变量。

### 22.5 E2E

关键路径：

1. 加载示例；
2. 导入 conformant；
3. 导入 recovered；
4. blocked 不污染工作区；
5. Map / Plan 同步；
6. 排序、跨日、候选；
7. 多步 Undo/Redo；
8. Provider 失败降级；
9. Autosave 恢复；
10. 导出再导入。

---

## 23. 架构决策记录

### ADR-001：P0 不建设业务后端

接受静态部署限制，保证开源 Demo 和本地优先边界。

### ADR-002：标准文件与工作区使用双模型

避免 UI、索引和 Provider 数据污染持久化契约。

### ADR-003：地图是可选增强

Core 不依赖地图 SDK；Provider 失败不阻塞编辑。

### ADR-004：普通编辑通过领域命令

为 Undo/Redo、测试、日志和 P1 Diff 复用统一变更语义。

### ADR-005：导入预览隔离

解析和修复结果在用户确认前不写入 Workspace。

### ADR-006：交通段文件层嵌套、领域层独立

兼顾 AI 生成友好与 Studio 编辑效率。

### ADR-007：候选实体保持身份

使用双向引用解决加入与退回时的数据丢失。

### ADR-008：Provider 只产生建议

贯彻人工值优先，避免自动重算破坏计划。

### ADR-009：Schema 目标版本冻结为 1.1.0

通过兼容字段补齐 CRS、候选关系、跨午夜和来源语义。

### ADR-010：Revision 只属于可携带标准文件

Autosave、Snapshot 和 Undo 不修改 revision。

---

## 24. P0 实施顺序

架构建议按以下里程碑实施：

### M0 仓库与契约

- pnpm workspace；
- Schema 1.1.0；
- 示例与 fixtures；
- CI；
- 基础测试。

### M1 Import Core

- JSON/YAML；
- Ajv；
- Migration；
- Normalize；
- Semantic validation；
- Issue；
- Preview。

### M2 Workspace Core

- Domain entities；
- Commands；
- Undo/Redo；
- Selectors；
- Export；
- Round-trip。

### M3 Local Persistence

- Dexie；
- Autosave；
- Snapshot；
- Import transaction；
- 恢复。

### M4 Studio Shell 与 Plan Mode

- 导入入口；
- 导入摘要；
- 日期与日程；
- 候选池；
- 预算；
- 问题中心；
- 来源与预约。

### M5 Static Map Mode

- MapLibre；
- PMTiles；
- Coordinate Surface；
- Map / Plan 联动；
- 预计算路线；
- Provider failure。

### M6 Live Provider Spike 与接入

- Provider Bundle；
- 地点搜索；
- 地理编码；
- 路线建议；
- 坐标系；
- 应用建议。

### M7 P0 Hardening

- Playwright；
- 浏览器兼容；
- 性能；
- 无障碍；
- README；
- GitHub Pages；
- Demo。

完整任务拆分见 `planning/slothtrip-p0-devplan-v0.1.md`。

---

## 25. 开发前门禁（整理复核）

截至 2026-08-01，进入 M0 前的文档与契约门禁如下：

- [x] PRD v0.2 Architecture Ready；
- [x] 技术选型报告；
- [x] 系统架构设计；
- [x] Schema 1.1.0 架构补丁；
- [x] Schema 1.1.0 经 Ajv 2020 strict mode + `ajv-formats` 编译，示例通过；
- [x] P0 里程碑拆分为可执行任务；
- [x] 每个任务定义验收与测试；
- [x] Live Provider Spike 决定为 M5 后独立验证，不作为首轮前置；
- [x] Codex 仓库初始化提示词；
- [x] Codex 分阶段实现提示词。

结论：可以开始 M0。可编译应用、锁文件和 CI 属于 M0 交付，M0 退出标准通过前不得开始 M1。
