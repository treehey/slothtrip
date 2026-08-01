# SlothTrip 技术调研与选型报告 v0.1

> 状态：Frozen for P0（实时 Provider 保持条件冻结）  
> 日期：2026-08-01  
> 输入文档：SlothTrip Studio PRD v0.2 — Architecture Ready、TripSpec Schema 1.1.0  
> 目标：冻结会影响系统架构和 P0 可行性的技术方向，不在本报告中完成详细系统设计

---

## 1. 结论摘要

SlothTrip P0 推荐采用以下技术组合：

| 领域 | 推荐方案 | 状态 |
|---|---|---|
| 应用框架 | React 19 + TypeScript + Vite | 建议冻结 |
| 包管理与仓库 | pnpm workspace，先不引入 Turborepo | 建议冻结 |
| UI 基础 | React Aria Components + Tailwind CSS + 自建设计令牌 | 建议冻结 |
| 拖拽编排 | dnd-kit，仅用于时间线、跨日移动和候选池 | 建议冻结 |
| 全局状态 | Redux Toolkit | 建议冻结 |
| Undo/Redo | 基于领域命令与 Immer inverse patches | 建议冻结 |
| JSON Schema 校验 | Ajv 2020 + `ajv-formats`，开启 strict mode | 建议冻结 |
| YAML | `yaml`，使用 `parseDocument` 获取错误位置 | 建议冻结 |
| 本地数据库 | IndexedDB + Dexie | 建议冻结 |
| 文件读写 | File Input / Drag & Drop / Blob Download 为基线；File System Access API 渐进增强 | 建议冻结 |
| 无 Key 地图演示 | MapLibre GL JS + 裁剪后的 PMTiles + 预计算路线 | 建议冻结 |
| 中国实时地图 | Provider Adapter；百度地图作为首个验证候选 | 条件推荐，需技术验证 |
| 高德地图 | 保留 Adapter 位置，不作为纯前端 P0 默认实现 | 延后 |
| 单元测试 | Vitest | 建议冻结 |
| 组件测试 | React Testing Library | 建议冻结 |
| 端到端测试 | Playwright | 建议冻结 |
| 部署 | GitHub Actions + GitHub Pages 静态部署 | 建议冻结 |
| 业务后端 | P0 不建设 | 冻结 |

核心架构策略：

> **SlothTrip 的核心编辑、校验、预算、本地存储和导出必须完全脱离地图供应商运行；地图是一项可增强能力，不是工作区可用性的前置条件。**

---

## 2. 从 PRD 与 Schema 提取的硬约束

技术方案必须满足：

1. 应用是本地优先的响应式 Web App；
2. P0 无账号、无业务后端、无云同步；
3. 在线 Demo 不要求用户配置 API Key；
4. 地图不可用时，导入、日程、预算、来源、本地保存和导出仍可使用；
5. 地图、地点搜索、地理编码和路线计算通过可替换 Provider Adapter；
6. TripSpec Schema 是标准文件的唯一持久化契约；
7. UI 状态、地图视口、展开状态、拖拽临时状态不得写入标准文件；
8. 导入预览与正式工作区隔离；
9. 导出前必须通过完整 Schema 校验；
10. 稳定 ID、来源、备注、预算、预约、保护状态和合法扩展字段必须无损往返；
11. 人工锁定值 > 人工值 > 地图计算值 > AI 原始估算；
12. Undo/Redo、自动保存、版本快照和标准文件 revision 必须分层；
13. P0 完成导入—编辑—导出闭环，AI Diff 属于 P1。

---

## 3. 地图技术调研

## 3.1 地图需求拆分

“地图能力”不是一个单一 SDK，至少包含五项不同能力：

1. **地图渲染**：底图、标记、路线图层和交互；
2. **地点搜索**：按关键词搜索 POI；
3. **地理编码**：地址与坐标互转；
4. **路线计算**：步行、公交、驾车等时间和距离；
5. **地点匹配**：把 AI 输出名称与供应商 POI 建立关联。

Provider Adapter 应按能力拆分，而不是假设一个供应商必须包办全部能力。

---

## 3.2 候选方案对比

### 方案 A：MapLibre GL JS + PMTiles

优势：

- MapLibre GL JS 是开源的 WebGL 地图库；
- 可渲染矢量瓦片和自定义图层；
- PMTiles 可以通过 HTTP Range Request 从单个静态文件读取地图；
- 可以部署在普通对象存储或 GitHub Pages；
- 不需要用户 API Key；
- 可将示例区域、字体和图标资源全部自托管；
- 非常适合作为 GitHub 在线 Demo 和地图服务不可用时的降级模式。

限制：

- MapLibre 只负责渲染；
- PMTiles 只提供底图数据；
- 不自动提供 POI 搜索、地理编码和路线计算；
- 全球完整地图文件可能过大；
- P0 应只内置示例旅行所需的裁剪区域，不能把全球地图打包进仓库。

结论：

> **作为 P0 的无 Key Demo 地图和离线降级渲染层。**

---

### 方案 B：公共 OpenStreetMap 瓦片服务器

优势：

- 接入简单；
- 无需自建瓦片。

限制：

- OpenStreetMap 官方公共瓦片服务是 best-effort 服务；
- 无 SLA；
- 禁止批量下载和预取；
- 高流量或不合规使用可能被阻断；
- 不适合作为正式产品和公开 Demo 的稳定依赖。

结论：

> **不作为 SlothTrip 默认底图来源。**

可以使用 OSM 数据制作自托管 PMTiles，但不能把 `tile.openstreetmap.org` 当成项目基础设施。

---

### 方案 C：OpenFreeMap 公共实例

优势：

- MapLibre 兼容；
- 无 Key、无需注册；
- 适合快速开发和全球地图演示。

限制：

- 公共实例不提供 SLA；
- 服务方可以改变或终止公共服务；
- 中国大陆体验和 POI 完整度不能作为 P0 产品保证；
- 仍是第三方网络依赖。

结论：

> 可作为开发期或非关键在线增强，不作为 P0 唯一底图依赖。

---

### 方案 D：高德地图

优势：

- 中国大陆 POI、地图和路线能力成熟；
- 支持步行、公交、驾车、骑行等路线；
- 适合中国用户的真实旅行规划。

关键限制：

- JS API 需要 Key 和安全密钥；
- 官方对新 Key 强烈建议通过代理服务器携带安全密钥；
- Web Service API 的 Key 不能安全地直接嵌入公开前端；
- 若严格按推荐安全方式使用，会引入服务端或边缘代理；
- 这与 P0“纯前端、无业务后端”的默认部署存在冲突。

结论：

> **保留 Provider Adapter，不作为 P0 纯前端默认实时 Provider。**

未来可以增加一个可选的无状态 Provider Gateway，但它不应成为 SlothTrip Core 的依赖。

---

### 方案 E：百度地图 JavaScript API

优势：

- 支持浏览器地图、地点检索和路线规划；
- JavaScript API 可使用 Web 端 AK，并通过 Referer 白名单限制；
- 浏览器内可完成驾车、公交、步行等路线查询；
- 相比需要安全密钥代理的方案，更接近纯静态应用部署要求；
- 中国大陆 POI 和路线能力适合首批目标用户。

限制：

- 需要项目维护者的 AK 和额度；
- 属于专有平台；
- 受配额、服务条款、域名白名单和平台变化影响；
- 百度使用 BD09，国内其他服务常使用 GCJ02，全球数据通常使用 WGS84；
- 路线、搜索和地图渲染可能与百度 Provider 深度绑定；
- 开源项目的本地克隆用户仍需要自行配置 AK 才能使用实时服务。

结论：

> **作为首个中国实时 Provider 的条件推荐方案，必须先完成技术验证。**

P0 在线 Demo 不依赖它才能运行；有 AK 时提供地点搜索和实时路线增强。

---

### 方案 F：openrouteservice / GraphHopper

优势：

- 有全球路线能力；
- 有开源、自托管路径；
- 适合未来全球 Provider。

限制：

- 官方托管服务需要 API Key 和额度；
- 自托管需要地图数据、内存和运维；
- 对中国大陆数据质量和合规体验需单独验证；
- 不适合作为 P0 静态仓库的必选基础设施。

结论：

> P2 或全球化阶段的候选，不进入 P0 默认栈。

---

## 3.3 推荐的地图分层

### P0 无 Key 模式

```text
StaticMapProvider
├── MapLibre GL JS
├── cropped-qingyuan.pmtiles
├── self-hosted sprites/fonts
├── sample place coordinates
└── precomputed route geometry/time/distance
```

能力：

- 显示示例地图；
- 显示地点和路线；
- 完成拖拽、排序、候选池和预算演示；
- 模拟路线变化；
- 不调用在线 POI 或路线服务。

### P0 实时增强模式

```text
ChinaLiveMapProvider
├── provider-native renderer
├── place search
├── geocoding
├── route calculation
└── provider POI references
```

首个验证候选为百度地图。

### 降级规则

当实时 Provider 不可用时：

- 保留原始地点名称和坐标；
- 显示预计算路线或简单连线；
- 路线问题标记为“待校验”；
- 不阻止编辑和导出；
- 问题中心新增 `MAP_PROVIDER_UNAVAILABLE`；
- 不使用虚构的实时交通结果。

---

## 3.4 Provider Adapter 最小能力模型

建议架构阶段以能力接口而不是供应商品牌建模：

```ts
type CoordinateReferenceSystem =
  | "WGS84"
  | "GCJ02"
  | "BD09"
  | "UNKNOWN";

interface ProviderCapabilities {
  render: boolean;
  placeSearch: boolean;
  geocode: boolean;
  reverseGeocode: boolean;
  routeWalking: boolean;
  routeDriving: boolean;
  routeTransit: boolean;
}

interface PlaceSearchProvider {
  searchPlaces(request: PlaceSearchRequest): Promise<PlaceSearchResult[]>;
}

interface RouteProvider {
  calculateRoute(request: RouteRequest): Promise<RouteResult>;
}

interface MapProvider {
  id: string;
  capabilities: ProviderCapabilities;
  createSession(options: MapSessionOptions): Promise<MapSession>;
}
```

关键规则：

- Provider 结果必须标记供应商、时间和坐标系；
- 地图结果不能直接覆盖人工值；
- 地图重新计算产生建议，再由用户确认；
- Provider 缓存不是标准文件的一部分；
- 标准文件不可保存供应商 SDK 对象；
- Provider 不支持某项能力时必须返回显式 capability，而不是运行时报错。

---

## 3.5 坐标系是当前架构阻塞项

当前 Schema 的 `geo` 只有经纬度，没有坐标参考系。

这在中国地图场景下不足以安全实现：

- WGS84；
- GCJ02；
- BD09；
- Provider 原生坐标；
- 不确定来源的 AI 坐标。

百度官方文档明确区分 WGS84、GCJ02 和 BD09，并提醒使用官方转换方法。高德与百度的坐标语义也不同。

架构冻结前必须决定以下之一：

### 推荐方案

在 Schema v1 正式冻结前，为 `geo` 增加：

```json
{
  "latitude": 23.6816,
  "longitude": 113.1056,
  "crs": "WGS84",
  "source": "manual"
}
```

建议 `crs` 支持：

- `WGS84`
- `GCJ02`
- `BD09`
- `UNKNOWN`

同时保留 `provider_refs`。

### 不推荐方案

约定所有坐标永远是 WGS84。

原因：部分中国 Provider 返回原生加密坐标，不能假设存在可靠、合规且无损的反向转换。

> **结论：坐标参考系必须在领域模型编码前冻结。**

---

## 4. 本地存储与文件能力

## 4.1 IndexedDB + Dexie

推荐 IndexedDB 作为浏览器本地数据基础，使用 Dexie 封装。

原因：

- IndexedDB 支持事务和结构化数据；
- 适合草稿、快照、缓存和设置；
- Dexie 提供 schema version、upgrade 和 transaction 能力；
- 比直接操作 IndexedDB 更适合维护；
- 不把工作区绑定到单个文件句柄。

建议本地表：

```text
workspaces
snapshots
import_previews
provider_cache
settings
```

### `workspaces`

保存当前规范化工作副本和非标准文件的工作区元数据。

### `snapshots`

保存导入前、批量操作前、恢复前等完整快照。

### `import_previews`

保存隔离导入结果。用户确认后才写入 workspace。

### `provider_cache`

保存可过期的地点匹配和路线结果，不进入标准 TripSpec 文件。

### `settings`

保存最近模式、界面偏好和 Provider 配置，不进入标准文件。

---

## 4.2 文件读写策略

### 基线能力

所有支持的浏览器都使用：

- `<input type="file">`；
- 拖拽文件；
- `File.text()`；
- Blob + Download；
- Web Share 可在后续按支持情况增强。

### 渐进增强

File System Access API 支持直接打开和写回本地文件，但主要在 Chromium 浏览器可用。

因此：

- 不作为 P0 验收前提；
- 通过 feature detection 启用；
- Safari 和 Firefox 继续使用导入/下载；
- 用户拒绝权限后不影响工作区；
- 文件句柄不得成为唯一恢复路径。

结论：

> **Dexie 是持久草稿，标准文件是用户可携带契约，File System Access 是可选便利功能。**

---

## 4.3 本地数据分层

```text
Standard TripSpec Document
  可导入、导出、传给 AI

Workspace Domain State
  正在编辑的规范化业务状态

Derived State
  问题、预算汇总、路线建议、索引

UI State
  当前日期、选中项、面板、地图视口

Provider Cache
  POI、路线和坐标匹配缓存

Undo/Redo History
  当前会话领域命令历史

Version Snapshot
  关键边界的完整可恢复副本
```

只有 Standard TripSpec Document 可以导出为标准文件。

---

## 5. 导入与 Schema 校验

## 5.1 推荐库

### JSON Schema：Ajv 2020

原因：

- 支持 JSON Schema Draft 2020-12；
- 支持独立的 2020 实例；
- strict mode 可以提前发现 Schema 中被忽略、模糊或不兼容的写法；
- 性能和生态成熟；
- 错误对象可以转换为 TripSpec Issue。

配置原则：

- 使用 `Ajv2020`；
- 开启 strict mode；
- 注册 `ajv-formats`，支持 Schema 使用的日期、日期时间和 URI；
- 不在校验阶段静默删除未知字段；
- 不依赖 `removeAdditional` 修复用户数据；
- Schema 编译在应用初始化时完成并复用。

### YAML：`yaml`

原因：

- 支持 YAML 1.2；
- 可运行在现代浏览器；
- `parseDocument` 提供 errors、warnings 和行列位置；
- 可限制 alias 展开，降低恶意或异常文件风险；
- 可用于 JSON 等价对象的导入。

---

## 5.2 导入流水线

```text
Read bytes
→ 文件大小与编码检查
→ JSON/YAML 识别
→ 语法解析
→ 根对象和版本识别
→ JSON Schema 校验
→ 容错标准化
→ 业务语义校验
→ Issue 归一化
→ 隔离导入预览
→ 用户确认
→ 当前工作区快照
→ 原子写入 Workspace
```

### 技术边界

- 每一步返回独立结果，不直接修改当前工作区；
- 标准化器生成新对象，不原地修改原始解析结果；
- 自动修复必须记录 `repair action`；
- 重复 ID 和无效引用不得静默处理；
- 恢复后的文档标记为 `recovered`；
- 只有导出前通过完整 Schema 和语义校验的文档才标记为 `conformant`；
- 导入失败不能破坏当前 workspace；
- 导入预览关闭后可以安全丢弃。

---

## 5.3 Issue 统一模型

建议：

```ts
type IssueSeverity = "fatal" | "error" | "warning" | "info";
type IssueStatus = "open" | "ignored" | "resolved";

interface TripIssue {
  id: string;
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
    | "merge"
    | "provider";
  messageKey: string;
  documentPath?: string;
  dayId?: string;
  itemId?: string;
  placeId?: string;
  suggestedAction?: string;
  repairId?: string;
}
```

导入摘要和问题中心必须消费同一 Issue 列表。

---

## 5.4 安全限制

架构阶段需要冻结可配置安全上限，包括：

- 文件字节数；
- YAML alias 数量；
- 数据嵌套深度；
- Day、Place、Item、Source 总数；
- 单个字符串长度；
- URL 数量；
- 单次导入处理时间。

推荐先建立异常文件测试语料，再确认具体阈值，避免凭空设定。

---

## 6. 前端框架与 UI

## 6.1 React + TypeScript + Vite

推荐原因：

- 适合复杂交互工作区；
- 地图、拖拽、状态管理和可访问性生态成熟；
- Vite 支持纯静态构建；
- 可直接部署 GitHub Pages；
- 无需 SSR、路由服务器或业务后端；
- 后续可复用到 Tauri。

不选择 Next.js 的原因：

- P0 不需要 SSR；
- 不需要 Server Actions；
- 不需要服务端路由；
- 会增加部署和边界复杂度；
- 容易让可选 Provider Proxy 与业务核心耦合。

---

## 6.2 UI 基础

推荐：

- Tailwind CSS：布局和视觉实现；
- CSS Variables：SlothTrip 设计令牌；
- React Aria Components：Dialog、Tabs、Popover、Menu、Button 等可访问交互；
- 自定义 SlothTrip 组件：地图节点、时间线、行程卡、问题标记；
- 不以通用后台模板或完整组件套件作为视觉基础。

原因：

- 产品要求接近高级消费应用，而不是后台仪表盘；
- React Aria 提供交互语义，不强制视觉风格；
- 可保留 iOS 式留白、层级和渐进披露；
- 自定义组件可以围绕地图和时间线建立差异化。

---

## 6.3 拖拽

推荐 dnd-kit，仅负责：

- 同日排序；
- 跨日移动；
- 候选加入日程；
- 正式项目退回候选池。

规则：

- 拖拽操作最终转化为领域命令；
- 不直接在组件中修改嵌套状态；
- 支持鼠标、触摸和键盘；
- 提供非拖拽替代操作；
- 地图节点拖动不直接等同于更改真实地点坐标；
- P0 不实现地图上的自由空间排布编辑。

---

## 7. 状态管理与 Undo/Redo

## 7.1 Redux Toolkit

SlothTrip 不只是简单表单，包含：

- 两种同步工作模式；
- 地图与时间线联动；
- 导入预览隔离；
- 派生预算和问题；
- Provider 异步结果；
- Undo/Redo；
- 快照恢复；
- P1 Diff 合并。

Redux Toolkit 的 action、reducer 和中间件模型更适合明确记录业务变更。

推荐状态划分：

```text
documentSlice
workspaceSlice
selectionSlice
issueSlice
providerSlice
importPreviewSlice
historySlice
settingsSlice
```

注意：

- `documentSlice` 不直接等于原始文件文本；
- 地图 SDK 实例不得进入 Redux；
- 大型 Provider geometry 不进入长期 Redux 历史；
- 派生数据优先使用 selector 计算或增量缓存。

---

## 7.2 Undo/Redo

推荐基于：

> 领域命令 + Immer patches / inverse patches

例如：

```text
ReorderItem
MoveItemToDay
AddCandidateToDay
ReturnItemToCandidatePool
UpdateItemField
ConfirmPlaceMatch
```

每个普通编辑命令记录：

- 正向 patch；
- 反向 patch；
- 命令描述；
- 受影响对象；
- 时间。

不进入普通 Undo/Redo 的操作：

- 新文件导入；
- AI 批量合并；
- 恢复旧版本；
- 清空工作区。

这些操作使用完整快照。

规则：

- 不能只支持一次撤销；
- 历史数量和内存预算由架构确定；
- 撤销后重新计算问题、预算和路线派生状态；
- Provider 网络结果不是独立 Undo 步骤；
- 人工确认应用地图建议才形成可撤销命令。

---

## 8. 测试策略

## 8.1 Vitest

用于：

- Schema 编译；
- 导入解析；
- 标准化；
- 引用校验；
- Issue 生成；
- 预算汇总；
- 时间排序；
- 候选关系；
- 命令和 Undo/Redo；
- 导出往返。

核心包应尽量保持无 DOM、无地图 SDK，便于快速单元测试。

## 8.2 React Testing Library

用于：

- 导入摘要；
- 问题中心；
- 项目详情；
- 候选池；
- 预算；
- 键盘操作；
- 无地图模式。

测试以用户可见行为为主，不测试内部组件实现。

## 8.3 Playwright

用于 Chromium、Firefox 和 WebKit 的关键端到端流程：

1. 加载示例；
2. 导入有效 JSON；
3. 导入可恢复 YAML；
4. 致命错误不污染当前工作区；
5. 调整顺序；
6. 地图和编排模式同步；
7. 候选加入和退出；
8. Undo/Redo；
9. 导出并重新导入；
10. 地图 Provider 失败降级；
11. 手机宽度下可查看；
12. IndexedDB 草稿恢复。

测试中默认使用 Fake Provider 或 Static Provider，避免依赖第三方在线服务。

---

## 9. 部署与仓库

## 9.1 GitHub Pages

推荐：

- Vite 静态构建；
- GitHub Actions 发布；
- 设置正确的 base path；
- Demo 不依赖后端；
- 示例 PMTiles 和预计算路线作为静态资源；
- Provider AK 仅在可接受风险和平台规则下配置；
- 没有 AK 时仍完整展示核心闭环。

## 9.2 Monorepo

推荐 pnpm workspace：

```text
slothtrip/
├── apps/
│   └── studio/
├── packages/
│   ├── schema/
│   ├── core/
│   ├── import/
│   ├── issues/
│   ├── map-provider/
│   ├── storage/
│   └── test-fixtures/
├── examples/
├── prompts/
└── docs/
```

暂不引入 Turborepo：

- P0 包数量有限；
- pnpm workspace 足够；
- 先降低配置和缓存复杂度；
- 出现真实构建性能问题后再引入任务编排工具。

---

## 10. Schema 与领域语义阻塞项

系统架构和领域模型编码前必须冻结：

## 10.1 坐标参考系

`geo.crs` 和坐标来源。

## 10.2 候选来源关系

建议正式项目增加或通过扩展保留：

```text
origin_candidate_id
```

需要明确：

- 候选加入日程后是否保留原候选对象；
- 正式项目退回时复用还是重建候选；
- 同一候选能否同时存在于多个日期。

## 10.3 值来源与覆盖

至少区分：

- AI 原始值；
- 地图计算值；
- 人工值；
- 人工锁定值。

地图重算只能生成建议，不能直接覆盖人工值。

## 10.4 跨午夜

需要选择：

- Item 允许结束时间小于开始时间并标记 next day；
- 或拆成两个 Item；
- 或 P0 降级为持续时长和说明。

推荐增加明确的日期偏移语义，不通过猜测判断。

## 10.5 交通段

需要明确：

- 交通段是否永远属于后一个 Item；
- 起终点变化时如何重建；
- 人工交通说明与地图结果能否并存；
- 路线 geometry 是否只做 Provider cache；
- 哪些交通字段进入标准文件。

## 10.6 历史分层

必须区分：

- Undo/Redo：当前会话细粒度操作；
- Autosave：当前 workspace 的恢复点；
- Snapshot：关键操作前后的完整副本；
- `revision`：标准文件的用户可见版本语义。

---

## 11. 必须完成的技术验证

## Spike A：无 Key 地图 Demo

验证：

- MapLibre 加载裁剪 PMTiles；
- GitHub Pages 支持 Range Request；
- 字体和 sprites 自托管；
- 清远示例路线可显示；
- 地图断网时工作区降级；
- 资源大小可接受。

通过标准：

- 用户无 Key 可以打开示例；
- 地图、地点和路线可见；
- 不请求 OSM 官方公共瓦片；
- 地图失败不影响日程编辑。

## Spike B：中国实时 Provider

以百度地图为首个候选验证：

- Web AK + Referer 白名单；
- 地图加载；
- POI 搜索；
- 地址解析；
- 步行、驾车、公交路线；
- BD09/GCJ02/WGS84 输入输出；
- 配额错误；
- 网络失败和降级；
- Provider SDK 是否能被彻底隔离。

通过后才能正式冻结为 P0 实时 Provider。

## Spike C：导入流水线

建立测试文件：

- 完全有效 JSON；
- 有效 YAML；
- JSON 语法错误；
- YAML alias 异常；
- 不支持版本；
- 重复 ID；
- 无效引用；
- 缺少坐标；
- 未知 extensions；
- 超大数据。

验证预览隔离和无损导出。

## Spike D：IndexedDB 恢复

验证：

- 自动保存；
- 页面刷新恢复；
- Schema 升级；
- 导入预览隔离；
- 快照恢复；
- 存储不可用和配额不足的错误提示。

## Spike E：Undo/Redo

验证：

- 同日排序；
- 跨日移动；
- 候选加入；
- 字段修改；
- 连续多步撤销和重做；
- 地图、预算和问题同步恢复；
- 历史内存控制。

---

## 12. 风险清单

| 风险 | 影响 | 应对 |
|---|---|---|
| 中国地图 Provider 需要 Key 和额度 | 在线实时能力不稳定 | Static Provider 保底，实时 Provider 可选 |
| 供应商坐标系不同 | 地点偏移、错误路线 | Schema 增加 CRS，禁止隐式转换 |
| 高德安全密钥要求代理 | 破坏纯前端边界 | P0 不默认采用，未来可选网关 |
| 百度 API 或配额变化 | Provider 功能失效 | Adapter、能力检测、降级 |
| PMTiles 资源过大 | 首次加载慢 | 只裁剪示例区域，不打包全球 |
| 浏览器存储被清理 | 草稿丢失 | 明确提示导出、快照、存储状态 |
| File System Access 兼容性不足 | Safari/Firefox 无法写回 | 仅渐进增强 |
| YAML 复杂别名 | 性能或安全问题 | 限制 alias、大小和深度 |
| Undo 历史占内存 | 长会话性能下降 | 命令粒度、历史上限、快照 |
| Provider SDK 污染领域模型 | 后续难替换 | SDK 对象只存在 Adapter 内 |
| UI 与 Schema 字段漂移 | 往返丢数据 | Schema 单一契约、round-trip 测试 |

---

## 13. 最终推荐

## 冻结

- React + TypeScript + Vite；
- pnpm workspace；
- React Aria Components + Tailwind；
- dnd-kit；
- Redux Toolkit + Immer patches；
- Ajv 2020 + `ajv-formats` + `yaml`；
- IndexedDB + Dexie；
- File API 基线、File System Access 渐进增强；
- MapLibre + PMTiles 作为无 Key Demo；
- Vitest + Testing Library + Playwright；
- GitHub Pages；
- P0 无业务后端。

## 条件冻结

- 百度地图作为首个中国实时 Provider；
- 通过 Provider Spike 后才能写入最终系统架构。

## 暂缓

- 高德默认 Provider；
- 自建路线引擎；
- 全球完整离线地图；
- Tauri；
- Service Worker 离线包；
- OPFS；
- Turborepo；
- P1 Diff 基础设施；
- 云端 Provider Gateway。

---

## 14. 对下一阶段的输入

系统架构设计可以直接采用以下边界：

```text
TripSpec File
      ↓
Import Pipeline
      ↓
Canonical Domain Model
      ↓
Command / State Layer
   ┌──┴────────────┐
Map Mode       Plan Mode
   ↓                ↓
Provider Layer   Derived Data
   └──┬────────────┘
Local Storage / Export
```

架构阶段仍需作出的产品内技术决定：

1. Schema CRS 修订；
2. 候选来源关系；
3. 跨午夜规则；
4. 交通值来源和覆盖；
5. Provider Adapter 具体接口；
6. Redux state 分区；
7. Snapshot 和 revision 语义；
8. 文件规模安全上限；
9. 实时 Provider Spike 结论；
10. P0 包边界和依赖方向。

这些冻结后，可以拆分 P0 任务并切换 Codex 编码。

---

## 15. 主要官方资料

1. MapLibre GL JS Documentation  
   https://maplibre.org/maplibre-gl-js/docs/

2. PMTiles Cloud Storage / GitHub Pages  
   https://docs.protomaps.com/pmtiles/cloud-storage

3. PMTiles + MapLibre  
   https://docs.protomaps.com/pmtiles/maplibre

4. OpenStreetMap Tile Usage Policy  
   https://operations.osmfoundation.org/policies/tiles/

5. 高德地图 JavaScript API Key 与安全密钥  
   https://lbs.amap.com/api/maps-javascript-api/prepare

6. 高德 Web Service 路径规划  
   https://lbs.amap.com/api/webservice/guide/api/direction

7. 百度地图 JavaScript API 账号和密钥  
   https://lbsyun.baidu.com/docs/jsapi?title=193

8. 百度地图 JavaScript API 路线规划  
   https://lbsyun.baidu.com/docs/jsapi?title=jspopularGL%2Fguide%2Frouteplan

9. 百度地图坐标转换说明  
   https://lbsyun.baidu.com/docs/jsapi?title=jspopularGL%2Fguide%2Fcoorinfo

10. File System Access API  
    https://developer.chrome.com/docs/capabilities/web-apis/file-system-access

11. Dexie API Reference  
    https://dexie.org/docs/API-Reference

12. Ajv JSON Schema 2020-12  
    https://ajv.js.org/json-schema.html

13. YAML JavaScript Library  
    https://eemeli.org/yaml/

14. Redux Toolkit  
    https://redux-toolkit.js.org/

15. dnd-kit  
    https://dndkit.com/

16. Playwright Browsers  
    https://playwright.dev/docs/browsers

17. Vite Static Deployment  
    https://vite.dev/guide/static-deploy.html
