# Codex Prompt 05 — SlothTrip M5 静态地图模式

前置条件：M4 主闭环通过。

执行 **M5：Static Map Mode**。

## 交付

- Provider contracts；
- Fake Provider；
- MapLibre Static Surface；
- 裁剪 PMTiles 和自托管资源；
- Coordinate Surface；
- Map Mode；
- 地图与 Plan 双向选择；
- 日期和路线；
- 候选点；
- stale route；
- Provider failure tests。

## 强制规则

- 无 API Key 可体验；
- 不请求 OSM 官方公共瓦片；
- MapLibre 只是渲染层；
- Provider SDK 对象不进入 Redux/Domain/Schema；
- UNKNOWN CRS 不伪装为精确地图；
- 排序后预计算路线必须标记 stale；
- 地图失败不影响日程、预算、保存和导出；
- 不引入实时中国地图 SDK。

完成后运行全量 unit、component、E2E 和 build。
