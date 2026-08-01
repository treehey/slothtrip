# Codex Prompt 04 — SlothTrip M4 Studio Shell 与编排模式

前置条件：M3 退出标准通过。

执行 **M4：Studio Shell 与 Plan Mode**，完成不依赖地图的导入—编辑—导出闭环。

## 视觉方向

- 简单易用；
- 直观；
- 少文字；
- 渐进披露；
- 高级消费应用感；
- 避免后台管理仪表盘；
- 电脑端规划优先；
- 手机 P0 只要求可打开和查看。

参考已冻结的两种模式：Map Mode 与 Plan Mode 共存，但本轮只完成 Plan Mode 和 Map Mode 占位入口。

## 交付

- 首页、示例、提示词；
- 导入预览；
- 问题中心；
- Plan Mode；
- 日期和项目详情；
- 预算、来源、预约和保护；
- 候选池；
- dnd-kit 排序/跨日/候选；
- 非拖拽替代操作；
- Undo/Redo UI；
- JSON 导出；
- 保存状态；
- 响应式查看；
- Component 和 Playwright tests。

## 强制规则

- 只使用 Redux 中同一份 Workspace；
- 不硬编码清远为唯一逻辑；
- Issue 从统一模型读取；
- Fatal 不可绕过；
- Map Mode 暂无地图时不能阻塞产品；
- 不能引入实时 Provider；
- 不能提前实现 AI Diff、A/B 预览或手机导出。

E2E 必须完成：

```text
加载示例
→ 调整排序
→ 候选加入
→ 修改预算
→ Undo/Redo
→ 导出
→ 重新导入
```
