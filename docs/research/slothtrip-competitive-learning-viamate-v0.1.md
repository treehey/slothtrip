# SlothTrip 竞品学习：ViaMate 吸收清单 v0.1

> 目的：把优秀设计转化为 SlothTrip 自己的产品原则，而不是复制 UI 或实现。
>
> 来源：`https://viamate.netlify.app` 与用户提供的 2026-08-17 HTML 快照；结论来自当时可见界面和前端 bundle 的点时检查。
>
> 证据边界：本文件是产品决策输入，不是 ViaMate 的完整功能、许可证或持续状态证明。站点后续可能变化；涉及代码或资产复用时必须重新核对来源和许可证。
>
> 规范地位：非权威研究材料；不得覆盖 PRD、Schema、系统架构或开发计划。

## 值得吸收

- 两阶段 AI 工作流：先商讨，再生成结构化行程；
- JSON/结构化输入的低门槛粘贴与透明 repair；
- 规划 → 旅途中执行 → 分享归档的连续生命周期；
- Today / Next、导航、预约、天气/风险对移动端更重要；
- 用户可理解的可靠性：已确认 / 参考 / 估算 / 待确认；
- “视觉分享物 + 可恢复数据”的组合。

## SlothTrip 的对应实现

### 导入

AI 输出出现代码围栏、BOM、智能引号、注释、末尾逗号等问题时，可以安全修复，但必须告诉用户修复了什么，并继续正式 Schema / semantic validation。

“安全修复”仅指 token-aware 且无歧义的语法修复；不得用正则改写字符串、URL 或旅行语义。无法唯一判断时必须 blocked。

### 执行

P0 前移 Today / Next；完整手机只读 HTML/PDF 仍放 P1。

### 分享

优先探索：

```text
Self-contained HTML
+ embedded TripSpec
```

不直接复制 PNG chunk / metadata 内嵌 JSON 的实现。

### 可靠性

内部 provenance 映射为旅行语言：

- 已确认；
- 参考；
- 估算；
- 待确认。

这些标签只做展示派生，不替代时间精度、route status、booking/payment/protection。当前没有来源事实的字段不得猜测标签。

## 不跟进为核心

- 主题换肤；
- 旅行回忆相册；
- 高复杂度 PDF 主题；
- 美食一级导航；
- 天气中心化首页；
- 高德专用业务模型；
- AI 生成后主要消费结果的一次性产品模型。

## SlothTrip 必须做得更深

- Map ↔ Timeline 双向定位；
- 拖拽排序与跨日移动；
- 候选池与正式/候选转换；
- A/B 影响；
- route stale；
- stable ID；
- provenance；
- locked / booked / paid；
- 来源和人工备注；
- Undo / Redo；
- Human ↔ Agent safe round-trip。

最终差异不是“我们也有 JSON、地图和 AI”，而是：

> **人和 Agent 可以长期围绕同一份开放旅行数据安全协作，而 Studio 是真正的可视化编排工作区。**
