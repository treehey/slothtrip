# Codex Prompt 07 — SlothTrip M7 P0 加固与发布

前置条件：M5 完成；M6 已形成 `accepted-for-p0`、`accepted-for-p1` 或 `rejected-and-static-only` 决策。

只执行 P0 加固与发布，不在发布阶段顺手加入 P1/P2 功能。

## 交付

- Chromium、Firefox、WebKit 主流程 E2E；
- 文件与结构化内容粘贴、recovered/blocked、原子提交；
- Plan 编排、Map/Plan 双向定位、地图降级；
- Today / Next 读取同一 Workspace，可靠性标签与时间精度、路线、预约、付款和保护状态保持独立；
- Undo/Redo、刷新恢复、导出和无损往返；
- 14 日、100 Place、500 Item 性能验证；
- 键盘、焦点、Dialog/Popover/Sheet、非颜色状态、触控目标和 reduced motion；
- Provider、PMTiles、路线和 IndexedDB 故障；
- Provider 请求披露、Key 隔离、安全外链、导入数据不执行；
- GitHub Pages、Live Demo、示例、Schema、提示词、隐私说明；
- README 首屏、30–60 秒 GIF/视频、CONTRIBUTING、LICENSE 与 good first issue；
- Release checklist 与已知限制。

README 与演示应优先展示：

```text
地图与时间线联动
→ 拖动调整
→ 路线变化或 stale
→ 候选加入
```

不得把 Schema、Issue 数量或“AI 行程审核”作为首屏主叙事。

## 最终输出

- Release checklist；
- 自动测试证据；
- 手工 QA 结果；
- 性能、无障碍、隐私和浏览器证据；
- 已知限制与 M6 决策；
- P0 是否可发布。

M7 PASS 即完成 P0 发布门禁。M8 Skill Preview 是发布后的独立 Companion Track，不得反向阻塞或扩大本阶段。
