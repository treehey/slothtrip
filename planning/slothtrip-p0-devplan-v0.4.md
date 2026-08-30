# SlothTrip P0 开发计划 v0.4 — Human × Agent Round-trip Revision

> 状态：Current M4–M7 Plan；M8 为发布后 Companion Track
>
> 产品基线：SlothTrip Studio PRD v0.3.2 — Human × Agent Visual Planning
>
> 数据契约：TripSpec Schema 1.1.0
>
> 替代版本：P0 开发计划 v0.2
>
> 修订范围：M4–M7 体验优先级，以及发布后的 M8 Skill Preview
>
> 不重写：M0–M3 已冻结的契约、Domain 与 Storage 边界；M4 只扩展 Importer 的安全语法 repair

---

## 1. 修订结论

P0 的核心目标保持为：

> 完成无需账号、业务后端和用户 AI Key 的导入—编排—导出闭环。

但 M4–M7 的产品重点修订为：

> **尽早形成地图与日程双向联动的可视化编排体验，而不是先做一个长期无地图的完整产品。**

实施顺序：

```text
M0 仓库与契约
→ M1 导入流水线
→ M2 工作区领域核心
→ M3 本地持久化
→ M4 Studio Shell 与编排基础
→ M5 地图—日程联动与完整可视化编排
→ M6 实时 Provider 技术验证与可选增强
→ M7 P0 加固与发布

发布后独立路线：M8 SlothTrip Skill Preview
```

其中：

- M0–M7 仍以 **Studio P0** 为主；
- M8 是首个公开版本之后的独立 Companion Track，不属于 P0 发布门禁；
- Skill 失败或延期不得阻塞 Studio 发布；
- P2 才考虑 MCP 和 Agent 直接调用领域命令。

M0–M3 沿用原计划和退出标准。

---

## 2. P0 完成定义

用户能够：

1. 打开在线 Demo；
2. 加载至少 3 日示例；
3. 导入有效 TripSpec JSON；
4. 粘贴 JSON/YAML 结构化行程代码；
5. 导入含可恢复问题的 YAML；
6. 在隔离预览中确认；
7. 进入地图模式并查看每日地点与路线；
8. 在地图和时间线之间双向定位；
9. 切换日期；
10. 调整同日顺序；
11. 跨日期移动项目；
12. 管理候选项目；
13. 修改时间、停留、交通、预算、来源、预约和保护状态；
14. 在调整后看到路线、预算和 stale 状态变化；
15. 多步 Undo/Redo；
16. 刷新页面后恢复本地草稿；
17. 地图不可用时继续编辑；
18. 导出符合 Schema 1.1.0 的 JSON；
19. 将导出文件重新导入，稳定 ID 和业务数据无损。
20. 查看由同一 Workspace 派生的 Today / Next；
21. 查看可靠性标签，同时保留时间精度、路线、预约、付款和保护状态；
22. 看见每项安全语法 repair，歧义输入保持 blocked。

---

## 3. 范围冻结

### 3.1 P0 必做

- Schema 1.1.0 与迁移；
- 中英文两阶段商讨/生成提示词；
- 导入错误修复提示词；
- JSON/YAML 文件导入；
- JSON/YAML 内容粘贴；
- Markdown 代码围栏清理；
- token-aware 无歧义语法 repair 与透明确认；
- 固定导入流水线；
- Issue 统一模型；
- 隔离导入预览；
- Workspace Domain；
- 编排模式；
- 地图模式；
- 地图与时间线双向定位；
- 日期切换与每日路线；
- 候选池基础操作；
- 基础交通段；
- 预算、来源、预约和保护状态；
- 保守派生的可靠性展示；
- 多步 Undo/Redo；
- Dexie 草稿、快照和原子导入；
- JSON 标准导出；
- 无 Key 示例地图；
- Static/Fake Provider；
- 地图故障降级；
- Today / Next 最小执行视图；
- GitHub Pages；
- 自动测试和无障碍基础。

### 3.2 P0 不做

- Studio 内置 AI；
- Studio 任意自然语言解析；
- Skill 不作为 P0 发布门禁；
- 账号和业务后端；
- 云同步和实时协作；
- 完整 AI 语义 Diff；
- 复杂 A/B 临时方案树；
- 本地版本历史 UI；
- 手机自包含只读导出；
- 手机完整编辑；
- 完整 AA 分账；
- 自动抓取攻略；
- 实时天气；
- 全局最优路线；
- 自建路线引擎。

---

## 4. 里程碑总览

| 里程碑 | 目标                     | 主要交付                                              | 退出标准                                                   |
| ------ | ------------------------ | ----------------------------------------------------- | ---------------------------------------------------------- |
| M0     | 仓库与契约可持续开发     | Monorepo、Schema、Prompts、Fixtures、CI               | 原计划不变                                                 |
| M1     | 文件可安全进入隔离预览   | Parser、Migration、Validator、Normalizer、Issue       | 原计划不变                                                 |
| M2     | 业务状态可编辑并无损导出 | Domain、Commands、Undo/Redo、Export                   | 原计划不变                                                 |
| M3     | 工作区可恢复且导入原子化 | Dexie、Autosave、Snapshot、Repository                 | 原计划不变                                                 |
| M4     | 建立可操作的编排工作区   | Shell、Import UI、Plan 基础、候选、Inspector、Export  | 无地图时可完成核心领域操作                                 |
| M5     | 形成完整可视化编排体验   | Static Map、Map Mode、时间线、双向定位、路线 stale    | 用户可在地图上理解并调整行程                               |
| M6     | 验证实时 Provider        | POI/Geocode/Route Spike、Adapter、门禁                | 通过门禁才进入发布能力                                     |
| M7     | P0 可公开发布            | E2E、性能、无障碍、文档、Pages                        | Release checklist 全通过                                   |
| M8     | 发布后 Skill Preview     | SKILL.md、reference、fixtures、TripSpec 生成/修改规范 | 输出通过 Schema 并进入隔离 Preview；安全重导入另按 P1 验收 |

---

## 5. M4：Studio Shell 与编排基础

### M4 目标

在不依赖在线地图 Provider 的条件下，把 M1–M3 能力连接成一个真实可操作的工作区，并为 M5 的地图—时间线联动提供稳定 UI 基础。

M4 不是最终产品体验。M4 的 Plan View 和状态模型必须能直接支持 M5。

### T4.1 App Shell

交付：

- 首页按用户目标区分三个主入口：试用示例、和 AI 一起规划、导入已有行程；
- 导入已有行程支持文件与结构化内容粘贴，不拆成互相竞争的一级入口；
- 打开本地草稿；
- 工作区；
- 当前日期；
- Map/Plan 模式切换；
- 问题中心；
- 导出入口；
- 本地保存状态；
- Undo/Redo。

约束：

- 不建设多项目云端列表；
- 不将技术 Schema 术语作为首页主文案；
- 不把“AI 审核”作为产品首页定位。
- AI 引导不得阻塞已有文件、粘贴内容或本地草稿的直接入口。

### T4.2 示例与两阶段提示词引导

- 清远或等价 3 日示例；
- 示例覆盖地图坐标、路线、候选、预算、来源、预约和问题；
- 第一阶段“商讨行程”提示词：主动补齐关键约束、反复调整可读方案、明确禁止输出 JSON；
- 第二阶段“生成 TripSpec”指令：要求在同一个 AI 对话中继续，只转换用户已经确认的方案并输出完整 JSON；
- 两个阶段均支持中英文切换和复制，内容从 `@slothtrip/prompts` 单一来源读取；
- 阶段卡片分别说明目的、复制动作、完成条件和下一步；第二阶段提供明确的“回到 Studio 导入”出口；
- Studio 不调用模型、不打开或读取外部对话、不发送旅行资料；阶段切换只表达用户意图，不伪装为已验证外部 AI 状态；
- Schema 版本放在高级信息中；
- 修复提示词入口；
- 已有 TripSpec 的用户可以完全跳过两阶段引导。

### T4.3 结构化内容粘贴

支持：

- 粘贴 JSON；
- 粘贴 YAML；
- 只清理包裹整个输入的单一三反引号代码围栏；多个围栏或围栏外存在非空白内容时 blocked；
- 用 token-aware 解析处理 BOM、JSON 注释和末尾多余逗号，不使用会改变字符串或 URL 的正则替换；
- 智能/全角引号仅在结构位置唯一可判定时修复，否则 blocked；
- 每个 repair 都生成 `RepairAction`，列出“修复了什么”，保留原文并维持行列映射；
- 自动识别内容类型；
- 与文件导入进入同一安全流水线；
- 粘贴错误显示行列和旅行语义说明。

不支持：

- 任意自然语言自动结构化；
- 调用模型修复。

### T4.4 导入预览 UI

- conformant/recovered/blocked；
- Issue 分组；
- repair 展示；
- 必须确认；
- fatal 禁止提交；
- 与当前工作区隔离；
- 预览摘要使用旅行语言。

### T4.5 Plan View 基础

- 日期导航；
- 日程项目；
- 时间精度；
- 停留时长；
- 交通段；
- 项目详情；
- 候选池；
- 预算概览；
- 来源；
- 预约；
- 付款与保护状态；
- 渐进披露。

Plan View 的布局应预留：

- 可缩放或收起的地图区域；
- 与地图共享 selected item；
- 与地图共享 current day；
- Inspector 和 Context Dock。

### T4.6 拖拽与替代操作

- 同日排序；
- 跨日移动；
- 候选加入；
- 正式项目退出；
- dnd-kit 键盘支持；
- 菜单/按钮替代拖拽；
- 拖动完成后只调用领域命令；
- UI 不直接修改 Domain。

### T4.7 可靠性展示映射

统一显示：

- 已确认；
- 参考；
- 估算；
- 待确认。

首批只覆盖现有领域事实可以保守派生的地点坐标、交通、金额和预约：

- Geo：manual/locked/confirmed → 已确认；provider → 参考；AI/auto-matched → 估算；unknown/unmatched/缺失 → 待确认；
- Transport：manual/locked/verified → 已确认；provider/map → 参考；AI/suggested → 估算；missing/failed → 待确认；stale 另行显示；
- Money：confirmed/paid → 已确认；estimated → 估算；缺失 → 待确认；paid 另行显示；
- Booking：booked → 已确认；unhandled/to_book/缺失 → 待确认；not_required/cancelled 不显示可靠性标签，业务状态、付款和 protection 另行显示；
- Time：只显示现有 precision，不生成可靠性标签，因为当前 Domain 没有时间来源。

映射由纯 selector 提供，不可编辑，不创建第二套 Domain 真值，也不得覆盖时间精度、route status、booking/payment/protection。

### T4.8 Issue 上下文展示

Issue 除问题中心外，应能附着到：

- 日程项目；
- 交通段；
- 项目详情；
- 导入预览。

不把问题中心做成进入工作区的阻塞首页。

### T4.9 Undo/Redo UI

- 多步；
- 操作描述；
- 键盘快捷键；
- 禁用状态；
- 导入/恢复边界；
- 与 Autosave 解耦。

### T4.10 导出 UI

- 导出前问题检查；
- JSON 下载；
- revision 变化；
- 导出后 dirty 状态；
- 重新导入验证；
- warning 不得伪装成 fatal。

### T4.11 响应式基础

- 电脑端为主要规划终端；
- 手机尺寸可打开和查看；
- 手机不要求复杂拖拽；
- Plan View 不出现横向溢出；
- Sheet/Dialog 支持键盘和触控。

### M4 退出标准

一条 Playwright 流程完成：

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

全过程不依赖在线地图。

另一条 Playwright 流程验证新手入口，不访问或模拟任何外部 AI：

```text
进入首页
→ 选择“和 AI 一起规划”
→ 查看阶段 1 目的并复制商讨提示词
→ 用户主动进入阶段 2
→ 看见“同一个 AI 对话”提示并复制生成指令
→ 回到导入入口
→ 粘贴测试 TripSpec
→ 进入隔离 Preview
```

测试只验证 Studio 内的引导、复制内容和导入衔接，不把剪贴板成功或阶段切换描述为外部 AI 已完成任务。

M4 通过后，UI 状态模型必须满足：

- 当前日期可由 Map/Plan 共享；
- 当前项目可由 Map/Plan 共享；
- 选择器不依赖具体地图 SDK；
- 路线 stale 可被 M5 直接显示；
- Context Dock 不重复维护领域状态。

同时满足：

- 两阶段提示词均来自 `@slothtrip/prompts`，与当前 Schema 版本绑定；商讨阶段不包含 JSON 输出要求，生成阶段要求完整 JSON；
- 首页无需理解 Schema 即可分辨“试用、AI 辅助、已有行程”三条路径，并能从任意引导阶段退出；
- fence/BOM/comment/trailing-comma 等安全 repair 有正反例测试，歧义输入 blocked；
- 可靠性展示映射有字段级 selector/component 测试，业务状态仍独立可见；

---

## 6. M5：地图—日程联动与完整可视化编排

### M5 目标

实现 SlothTrip 的核心体验：

> 用户可以在地图上理解行程，在时间线上调整行程，并立即看到两者同步变化。

### T5.1 Provider Contracts

- MapSurfaceAdapter；
- PlaceSearchAdapter；
- GeocodingAdapter；
- RouteCalculationAdapter；
- ProviderBundle；
- capability；
- contract tests。

业务层不得依赖某个供应商 SDK 对象。

### T5.2 Fake Provider

- 固定 POI；
- 固定路线；
- 成功/失败/超时/取消；
- Playwright 可控；
- 可模拟地点歧义和路线缺失。

### T5.3 Static Map Surface

- MapLibre GL JS；
- 裁剪 PMTiles；
- 自托管 sprites/fonts；
- 示例坐标；
- 预计算路线；
- 不请求 OSM 官方公共瓦片。

### T5.4 Coordinate Surface 降级

- 使用真实坐标投影点和连线；
- 不虚构道路；
- UNKNOWN CRS 提示；
- MapLibre 失败时自动降级；
- 仍支持选中、编号和日期切换。

### T5.5 Map Mode

必须实现：

- 地图占主要空间；
- 正式地点编号；
- 类别、候选、待确认和受保护状态；
- 当前日期路线；
- 起点、终点和住宿节点；
- 轻量时间线；
- 日期切换；
- 当前项目 Inspector；
- 候选 Context Dock；
- 路线 Issue 叠加。

### T5.6 Map/Plan 双向定位

- 点击地图节点定位到时间线项目；
- 点击时间线项目聚焦地图节点；
- 当前日期同步；
- 当前选中项目同步；
- 选中状态使用同一 selector；
- 焦点切换有适度动画；
- reduced motion 下不使用脉冲或飞行动画。

这是 M5 的核心验收项。

### T5.7 地图内编排

支持：

- 通过轻量时间线调整顺序；
- 候选点加入当前日期；
- 正式项目退回候选；
- 调整后路线重绘或标记 stale；
- 不要求直接拖动地图节点改变业务顺序。

### T5.8 路线和 stale 表达

排序或跨日后：

- 旧路线保留但明确标记 stale；
- 可显示简单直线或预计算替代；
- 不伪装为实时验证；
- 对应交通段和 Issue 同步；
- 用户可以继续编辑和导出带 warning 的行程。

### T5.9 地图视觉层级

约束：

- 地图是基础层；
- Plan 主面板使用稳定不透明表面；
- 毛玻璃仅用于浮动工具栏、Sheet 和 Context Dock；
- 不使用解释设计理念的 HUD；
- 不堆叠永久图例；
- 路线、选中状态和主要操作统一使用主强调色；
- 成功、warning 和 fatal 语义与 Issue 一致；
- 地图节点、时间线节点和路线编号一致。

### T5.10 Today / Next 最小执行视图

至少显示：

- 当前日期；
- 当前 / 下一项正式日程；
- 计划时间和停留；
- 建议出发时间（可计算时）；
- 交通方式和耗时；
- 预约 / paid / locked 关键信息；
- 外部导航；
- 可靠性标签；

不建立第二套 itinerary state，不读取实时位置，不自动重排，不接入实时天气；地图 Provider 失败时优雅降级。

### T5.11 移动端查看

移动端 P0：

- 地图可查看；
- 日期可切换；
- 时间线可滚动；
- 地图与列表可相互定位；
- 详情使用单一 Bottom Sheet；
- 候选、详情和问题不可同时堆叠；
- 不要求完整拖拽和复杂编排。

### T5.12 Provider 故障测试

覆盖：

- 地图脚本加载失败；
- PMTiles 失败；
- 路线数据缺失；
- Provider 超时；
- 地点坐标未知；
- UI 继续编辑、保存和导出。

### M5 退出标准

用户能够完成：

```text
打开示例
→ 在地图上切换 Day 1 / Day 2
→ 点击地图点定位时间线
→ 点击时间线聚焦地图点
→ 调整两个地点顺序
→ 看到路线变化或 stale
→ 加入一个候选地点
→ 查看预算和结束时间变化
→ 切换到 Plan View 继续详细编辑
→ 打开 Today / Next 查看下一站
```

同时满足：

- 无 API Key 可完成示例；
- Map/Plan 使用同一领域状态；
- 地图失败不影响 P0 闭环；
- 桌面和手机查看无横向溢出；
- 无障碍基础通过。

---

## 7. M6：实时 Provider Spike

### M6 目标

验证首个真实地区 Provider 是否能以可接受的安全、成本和部署方式进入 P0 发布。

M6 不应反向污染 Core、Domain 或标准文件。

### 验证能力

- POI 搜索；
- 地理编码；
- 地点候选；
- 驾车、步行、骑行或公共交通路线；
- 距离和耗时；
- 错误、额度和超时；
- 坐标系输入输出；
- Provider 数据来源和时间戳。

### 门禁

只有同时满足以下条件才进入发布能力：

- Web 部署方式符合供应商条款；
- Key/AK 保护方案可接受；
- SDK 对象不进入 Core/Domain/Redux 持久化状态；
- 可通过 Adapter 隔离；
- 失败可降级；
- 数据来源和置信度可展示；
- 自动测试使用 Fake Provider；
- 隐私披露清楚；
- 额度和缓存策略可控。

### 部署选项

按优先级验证：

1. 前端受限 Key + 域名白名单；
2. 用户自带 Key；
3. 可选薄代理，只转发、缓存和限流，不存储行程正文；
4. 实时 Provider 延期，P0 使用 Static Provider。

不要为了 M6 临时构建账号、云数据库或完整业务后端。

### M6 退出结果

必须形成明确决策：

- `accepted-for-p0`；
- `accepted-for-p1`；
- `rejected-and-static-only`。

不能以“部分完成”长期悬置。

---

## 8. M7：P0 加固与发布

### T7.1 E2E

覆盖：

- 示例主流程；
- 文件与粘贴导入；
- recovered 和 blocked；
- Plan 编排；
- Map/Plan 联动；
- 地图降级；
- Undo/Redo；
- 刷新恢复；
- 导出和往返。
- Today / Next；
- 可靠性展示与独立业务状态；

### T7.2 性能

验证：

- 14 日；
- 100 Place；
- 500 Item；
- 日期切换；
- 拖拽；
- Map selector；
- Autosave；
- 地图资源；
- 地图失败恢复。

### T7.3 无障碍

- 键盘；
- 焦点；
- Dialog/Popover/Sheet；
- 非颜色状态；
- 触控目标；
- reduced motion；
- 地图文本替代；
- 拖拽替代操作。

### T7.4 隐私与安全

- Provider 请求披露；
- Key 不进入 TripSpec；
- 安全新窗口；
- 导入数据不执行；
- 本地保存说明；
- YAML 和文件规模限制；
- 粘贴输入使用同一安全限制；
- 可选代理不记录行程正文。

### T7.5 发布材料

- README 首屏；
- 30–60 秒 GIF 或视频；
- Live Demo；
- 示例行程；
- Schema；
- 提示词；
- 隐私与 Provider 说明；
- CONTRIBUTING；
- LICENSE；
- GitHub Pages。

README 首屏演示应优先展示：

```text
地图与时间线联动
→ 拖动调整
→ 路线变化
→ 候选加入
```

而不是展示 Schema 或 Issue 数量。

---

## 9. M8：SlothTrip Skill Preview（发布后 Companion Track）

### M8 目标

在 M7 发布门禁通过后，提供一个可以在支持 Agent Skill 的环境中使用的官方 SlothTrip Skill，让用户无需理解 TripSpec 即可生成、整理和修改结构化行程，再交给 Studio 可视化编排。M8 不改变 P0 完成定义。

### T8.1 Skill 文件结构

建议：

```text
skill/
├── SKILL.md
├── reference.md
├── examples/
│   ├── plan-input.md
│   ├── import-input.md
│   └── revise-input.md
└── fixtures/
    ├── expected-plan.json
    └── expected-revise.json
```

### T8.2 Skill 核心工作流

提供四类语义任务：

- plan；
- import；
- revise；
- explain。

不要求使用 slash command；具体 Agent 平台可以用自然语言触发。

### T8.3 TripSpec 契约

Skill 必须：

- 使用当前 Schema 版本；
- 输出完整文档；
- 保持 stable ID；
- revise 时不得静默删除人工数据；
- locked / booked / paid 优先保护；
- 不确定值明确标记；
- 不写入 Agent 平台私有元数据；
- 不绕过 Studio 导入预览。

### T8.4 与 Studio 的边界

Skill 不负责：

- 地图 UI；
- 拖拽；
- Undo/Redo；
- 本地持久化；
- 最终人工确认；
- 保证真实路线和营业时间绝对准确。

Skill 的输出必须回到 Studio 继续：

```text
Skill
→ TripSpec
→ Import Preview
→ Studio Map / Plan
```

### T8.5 Skill 测试

至少准备：

- 3 日城市自由行生成；
- 多城市非自驾行程；
- 已有攻略整理；
- revise 保持稳定 ID；
- revise 不修改 locked 项；
- revise 不删除 booked/paid；
- 输入信息不足时保留 unknown；
- 无效输出必须能被 Schema 测试发现。

### T8.6 许可证与参考项目

可以研究开源旅行 Skill 的：

- 文档组织；
- Agent / data / renderer 分层；
- reliability 表达；
- HTML 交付。

不得直接复制第三方品牌文案、垂直领域规则、Schema 或 UI 资产，除非明确依据许可证复用并保留必要归属。

### M8 退出标准

- Skill 有清晰 README / SKILL.md；
- 至少三个真实示例能产生合法 TripSpec；
- revise fixture 保持 stable ID 和人工保护字段；
- Studio 可以把 Skill 输出作为整文件隔离 Preview 导入；
- Skill 不引入 Studio 运行时依赖；
- Skill 延期不影响 P0 发布；
- 不把 P0 隔离导入描述为 P1 的安全重导入或保护合并。

---

## 10. 跨任务测试矩阵

| 能力                     |     Unit | Component |           E2E |
| ------------------------ | -------: | --------: | ------------: |
| Schema                   |     必须 |         — |      导入覆盖 |
| Migration                |     必须 |         — |    旧文件导入 |
| Content Paste            |     必须 |      必须 |          必须 |
| Safe Syntax Repair       |     必须 |      必须 | 文件/粘贴一致 |
| Import Preview           |     必须 |      必须 |          必须 |
| Issue                    |     必须 |      必须 |          必须 |
| Domain Mapper            |     必须 |         — |      往返覆盖 |
| Commands                 |     必须 |      部分 |          必须 |
| Undo/Redo                |     必须 |      必须 |          必须 |
| Budget                   |     必须 |      必须 |          必须 |
| Candidate                |     必须 |      必须 |          必须 |
| Storage                  |     必须 |         — |          必须 |
| Export                   |     必须 |      必须 |          必须 |
| Provider Contract        |     必须 |         — | Fake Provider |
| Map/Plan Sync            | Selector |      必须 |          必须 |
| Route Stale              |     必须 |      必须 |          必须 |
| Reliability Presentation | Selector |      必须 |          必须 |
| Today / Next             | Selector |      必须 |          必须 |
| Provider Failure         |     必须 |      必须 |          必须 |
| Mobile View              |        — |      必须 |          必须 |

---

## 11. 文档与实现规则

Codex 必须：

- 优先阅读 PRD v0.3.2；
- 不重新将产品定义为 AI 审核器；
- 不退化为通用地图；
- 不把 TripSpec 技术术语放到普通用户主流程；
- 不提前实现 P1/P2；
- 不让 Map View 维护独立业务状态；
- 不让 Provider 覆盖人工值；
- 不让 Skill / 外部 Agent 静默覆盖 locked / booked / paid；
- stable ID、provenance 和人工数据保留必须服务于 Human ↔ Agent round-trip；
- 不把 UI 状态写入 Schema；
- 不删除未知 extensions；
- 不以“有地图截图”代替真实 Map/Plan 联动；
- 运行完整质量门禁；
- 报告风险和未完成项。

Codex 不得：

- 创建与领域状态脱节的假 UI；
- 直接复制独立 HTML 原型的临时状态模型；
- 让候选池和 Inspector 同时覆盖主要地图内容；
- 在移动端简单纵向堆叠桌面布局；
- 把完整 Diff 或自由文本解析带入 P0；
- 为接入 Provider 建设未经批准的业务后端；
- 以视觉装饰替代信息层级。

---

## 12. M4 开工门禁

M4 开始前确认：

- [ ] M3 已通过退出标准；
- [ ] PRD v0.3.2 已成为当前产品规范源；
- [ ] 本开发计划已替代旧计划中 M4–M7 的范围；
- [ ] Map/Plan shared selection contract 已明确；
- [ ] UI 使用 M2 Commands 和 Selectors；
- [ ] 导入预览和 Workspace 状态边界明确；
- [ ] 独立原型只作为视觉与交互参考；
- [ ] 不把原型的 standalone state 直接移植进生产代码。
