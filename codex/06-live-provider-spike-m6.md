# Codex Prompt 06 — SlothTrip M6 实时 Provider Spike

这是独立技术验证，不得在 M5 之前执行，也不得未经评审合入主线。

目标：验证首个中国实时 Provider 是否能在不破坏 TripSpec 架构边界的前提下提供地图、POI、地理编码和路线能力。

必须验证：

- 合法 Key/AK 和域名白名单方案；
- 服务条款和开源 Demo 使用方式；
- capability；
- WGS84/GCJ02/BD09；
- 搜索、地理编码、驾车、公交、步行；
- 配额、网络失败、取消、超时；
- 降级到 Static Provider；
- SDK 完全隔离；
- Provider 只返回 Suggestion；
- 隐私披露；
- contract tests；
- Fake Provider 可替代 E2E。

禁止：

- 临时增加业务后端；
- 将 Key 写入仓库；
- 将 Provider 类型泄漏到 Core；
- 让 Provider 结果直接覆盖人工值；
- 为通过 Spike 修改产品规则。

最终输出一份 Go/No-Go 决策，不通过则删除或隔离实验代码。
