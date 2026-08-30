# SlothTrip P0 开发计划 v0.2 — Visual Planning Revision

> 状态：Superseded by [P0 开发计划 v0.4](slothtrip-p0-devplan-v0.4.md)；保留用于计划演进追溯
>
> 产品基线：SlothTrip Studio PRD v0.3 — Visual Planning
>
> 数据契约：TripSpec Schema 1.1.0
>
> 修订范围：后续里程碑与体验优先级
>
> 不重写：M0–M3 已冻结的契约、Importer、Domain 与 Storage 边界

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
```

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

---

## 3. 范围冻结

### 3.1 P0 必做

- Schema 1.1.0 与迁移；
- 中英文首次生成提示词；
- 导入错误修复提示词；
- JSON/YAML 文件导入；
- JSON/YAML 内容粘贴；
- Markdown 代码围栏清理；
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
- 多步 Undo/Redo；
- Dexie 草稿、快照和原子导入；
- JSON 标准导出；
- 无 Key 示例地图；
- Static/Fake Provider；
- 地图故障降级；
- GitHub Pages；
- 自动测试和无障碍基础。

### 3.2 P0 不做

- 内置 AI；
- 任意自然语言解析；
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

| 里程碑 | 目标                     | 主要交付                                             | 退出标准                     |
| ------ | ------------------------ | ---------------------------------------------------- | ---------------------------- |
| M0     | 仓库与契约可持续开发     | Monorepo、Schema、Prompts、Fixtures、CI              | 原计划不变                   |
| M1     | 文件可安全进入隔离预览   | Parser、Migration、Validator、Normalizer、Issue      | 原计划不变                   |
| M2     | 业务状态可编辑并无损导出 | Domain、Commands、Undo/Redo、Export                  | 原计划不变                   |
| M3     | 工作区可恢复且导入原子化 | Dexie、Autosave、Snapshot、Repository                | 原计划不变                   |
| M4     | 建立可操作的编排工作区   | Shell、Import UI、Plan 基础、候选、Inspector、Export | 无地图时可完成核心领域操作   |
| M5     | 形成完整可视化编排体验   | Static Map、Map Mode、时间线、双向定位、路线 stale   | 用户可在地图上理解并调整行程 |
| M6     | 验证实时 Provider        | POI/Geocode/Route Spike、Adapter、门禁               | 通过门禁才进入发布能力       |
| M7     | P0 可公开发布            | E2E、性能、无障碍、文档、Pages                       | Release checklist 全通过     |

---

## 5. M4：Studio Shell 与编排基础

### M4 目标

在不依赖在线地图 Provider 的条件下，把 M1–M3 能力连接成一个真实可操作的工作区，并为 M5 的地图—时间线联动提供稳定 UI 基础。

M4 不是最终产品体验。M4 的 Plan View 和状态模型必须能直接支持 M5。

### T4.1 App Shell

交付：

- 首页；
- 试用示例；
- 导入文件；
- 粘贴结构化代码；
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

### T4.2 示例与提示词

- 清远或等价 3 日示例；
- 示例覆盖地图坐标、路线、候选、预算、来源、预约和问题；
- 提示词中英文切换和复制；
- Schema 版本放在高级信息中；
- 修复提示词入口。

### T4.3 结构化内容粘贴

支持：

- 粘贴 JSON；
- 粘贴 YAML；
- 自动去除三反引号代码围栏；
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

### T4.7 Issue 上下文展示

Issue 除问题中心外，应能附着到：

- 日程项目；
- 交通段；
- 项目详情；
- 导入预览。

不把问题中心做成进入工作区的阻塞首页。

### T4.8 Undo/Redo UI

- 多步；
- 操作描述；
- 键盘快捷键；
- 禁用状态；
- 导入/恢复边界；
- 与 Autosave 解耦。

### T4.9 导出 UI

- 导出前问题检查；
- JSON 下载；
- revision 变化；
- 导出后 dirty 状态；
- 重新导入验证；
- warning 不得伪装成 fatal。

### T4.10 响应式基础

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

M4 通过后，UI 状态模型必须满足：

- 当前日期可由 Map/Plan 共享；
- 当前项目可由 Map/Plan 共享；
- 选择器不依赖具体地图 SDK；
- 路线 stale 可被 M5 直接显示；
- Context Dock 不重复维护领域状态。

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

### T5.10 移动端查看

移动端 P0：

- 地图可查看；
- 日期可切换；
- 时间线可滚动；
- 地图与列表可相互定位；
- 详情使用单一 Bottom Sheet；
- 候选、详情和问题不可同时堆叠；
- 不要求完整拖拽和复杂编排。

### T5.11 Provider 故障测试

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

## 9. 跨任务测试矩阵

| 能力              |     Unit | Component |           E2E |
| ----------------- | -------: | --------: | ------------: |
| Schema            |     必须 |         — |      导入覆盖 |
| Migration         |     必须 |         — |    旧文件导入 |
| Content Paste     |     必须 |      必须 |          必须 |
| Import Preview    |     必须 |      必须 |          必须 |
| Issue             |     必须 |      必须 |          必须 |
| Domain Mapper     |     必须 |         — |      往返覆盖 |
| Commands          |     必须 |      部分 |          必须 |
| Undo/Redo         |     必须 |      必须 |          必须 |
| Budget            |     必须 |      必须 |          必须 |
| Candidate         |     必须 |      必须 |          必须 |
| Storage           |     必须 |         — |          必须 |
| Export            |     必须 |      必须 |          必须 |
| Provider Contract |     必须 |         — | Fake Provider |
| Map/Plan Sync     | Selector |      必须 |          必须 |
| Route Stale       |     必须 |      必须 |          必须 |
| Provider Failure  |     必须 |      必须 |          必须 |
| Mobile View       |        — |      必须 |          必须 |

---

## 10. 文档与实现规则

Codex 必须：

- 优先阅读 PRD v0.3；
- 不重新将产品定义为 AI 审核器；
- 不退化为通用地图；
- 不把 TripSpec 技术术语放到普通用户主流程；
- 不提前实现 P1/P2；
- 不让 Map View 维护独立业务状态；
- 不让 Provider 覆盖人工值；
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

## 11. M4 开工门禁

M4 开始前确认：

- [x] M3 已通过退出标准；
- [ ] PRD v0.3 已成为当前产品规范源；
- [ ] 本开发计划已替代旧计划中 M4–M7 的范围；
- [ ] Map/Plan shared selection contract 已明确；
- [ ] UI 使用 M2 Commands 和 Selectors；
- [ ] 导入预览和 Workspace 状态边界明确；
- [ ] 独立原型只作为视觉与交互参考；
- [ ] 不把原型的 standalone state 直接移植进生产代码。
