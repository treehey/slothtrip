# Codex Prompt 05 — SlothTrip M5 地图—日程联动

前置条件：M4 退出标准通过，共享日期/选中状态与 Plan View 稳定。

只执行 **M5：地图—日程联动与完整可视化编排**。

目标：用户可以在地图上理解行程，在时间线上调整行程，并立即看到两者同步变化。不能用一张地图截图或独立假状态代替真实联动。

## 交付

- MapSurface、PlaceSearch、Geocoding、RouteCalculation contracts 与 ProviderBundle；
- 可控成功、失败、超时、取消和歧义地点的 Fake Provider；
- MapLibre Static Surface、裁剪 PMTiles、自托管 sprites/fonts 与预计算路线；
- Coordinate Surface 降级；
- 正式地点编号、类别/候选/待确认/受保护状态；
- 当前日期路线、起终点、住宿和交通节点；
- 地图占主空间的 Map Mode、轻量时间线、Inspector 与候选 Context Dock；
- Map/Plan 共用日期、选中项目和候选状态；
- 地图节点 → 时间线、时间线 → 地图的双向定位；
- 轻量时间线排序、候选加入、正式项目退回；
- 路线重绘或 stale、Issue 和预算/结束时间派生反馈；
- 读取同一 Workspace 的 Today / Next 最小执行视图：当前日期、当前/下一项、时间、交通、预约/付款/保护、外部导航；
- 桌面与移动端查看、reduced motion；
- Provider failure 的 unit、component 与 Playwright 测试。

## 强制规则

- 无 API Key 可完整体验示例；
- 不请求 OSM 官方公共瓦片；
- MapLibre 只是渲染层，业务层不依赖 SDK 对象；
- Provider SDK 对象不进入 Redux、Domain、Dexie Workspace 或 Schema；
- Map/Plan 读取同一 Commands、Selectors 和 selection contract；
- UNKNOWN CRS 不伪装为精确地图；
- 不虚构道路，降级 Surface 只按真实坐标投影点和连线；
- 排序后旧路线必须更新或明确标记 stale；
- 地图失败不影响日程、候选、预算、保存和导出；
- 不引入实时中国地图 SDK；
- 不要求拖动地图节点改变业务顺序；
- 候选、详情和问题不可在移动端同时覆盖主要内容。
- Today / Next 不建立第二套 itinerary state，不读取实时位置，不接入实时天气；

## 核心 E2E

```text
打开示例
→ 在地图切换 Day 1 / Day 2
→ 点击地图点定位时间线
→ 点击时间线聚焦地图点
→ 调整两个地点顺序
→ 看到路线变化或 stale
→ 加入一个候选地点
→ 查看预算和结束时间变化
→ 切换 Plan View 继续详细编辑
→ 打开 Today / Next 查看下一站
```

完成后运行完整 unit、component、E2E、`pnpm check` 与 `pnpm build`，并验证地图加载失败、PMTiles 失败、路线缺失、超时和未知坐标均不破坏 P0 闭环。
