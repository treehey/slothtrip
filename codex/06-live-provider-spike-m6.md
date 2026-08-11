# Codex Prompt 06 — SlothTrip M6 实时 Provider Spike

这是独立技术验证，不得在 M5 之前执行，也不得未经评审合入发布能力。

目标：验证首个真实地区 Provider 是否能在不破坏 TripSpec 架构边界的前提下提供 POI、地理编码和路线增强。M6 不得反向污染 Core、Domain 或标准文件。

## 必须验证

- Web 部署、Key/AK、域名白名单与服务条款；
- POI 搜索、地理编码、地点候选与路线能力；
- WGS84/GCJ02/BD09 输入输出；
- 距离、耗时、来源、置信度和时间戳；
- 配额、网络失败、取消和超时；
- capability 与 contract tests；
- SDK 完全隔离，Provider 只返回 Suggestion；
- Fake Provider 可替代自动测试；
- 降级到 Static/Coordinate Surface；
- 隐私披露、额度、缓存和日志边界。

## 按优先级验证部署方式

1. 前端受限 Key + 域名白名单；
2. 用户自带 Key；
3. 可选薄代理，只转发、缓存和限流，不保存行程正文；
4. 实时 Provider 延期，P0 使用 Static Provider。

## 禁止

- 为 Spike 建设账号、云数据库或完整业务后端；
- 将 Key 写入仓库或 TripSpec；
- 将 Provider 类型或 SDK 对象泄漏到 Core；
- 让 Provider 结果直接覆盖人工值；
- 为通过 Spike 修改产品规则；
- 使用无法满足条款、隐私或降级门禁的能力进入发布路径。

## 最终结果

必须形成且只能形成一个明确决策：

- `accepted-for-p0`；
- `accepted-for-p1`；
- `rejected-and-static-only`。

同时报告证据、限制、成本、隐私影响和清理结果。不能以“部分完成”长期悬置；不通过时删除或隔离实验代码。
