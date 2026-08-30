# Codex Prompt 04 — SlothTrip M4 Studio Shell 与编排基础

前置条件：M3 退出标准通过；PRD v0.3.2 与 P0 开发计划 v0.4 已成为当前规范源。

执行前完整阅读 `planning/m4-studio-shell-execution-plan.md`。该文件把 M4 拆分为 M4-A—M4-F，并冻结 Studio Runtime、共享 UI 状态、Core 命令补齐、测试和提交边界。实施期间持续维护 `codex/m4-execution.md`。

只执行 **M4：Studio Shell 与编排基础**。在不依赖在线地图 Provider 的条件下，把 M1–M3 连接成真实可操作的工作区，并为 M5 的地图—时间线联动建立共享 UI 状态。

M4 不是最终产品体验，不得把长期无地图界面包装成完整 SlothTrip。

## 开工预检

- 明确 Map/Plan 共用的 `currentDayId`、`selectedItemId` 与模式状态；
- 审计 `@slothtrip/prompts` 当前首次生成提示词，把 M4 所需的“商讨行程”和“生成 TripSpec”拆成稳定、可测试的中英文资产；
- UI 只通过 M2 Commands 和 Selectors 修改/读取领域状态；
- 可靠性展示只从现有 Geo/Transport/Money/Booking 字段派生；时间没有来源字段，不得猜测标签；
- 审计时间、预算、来源、预约和保护字段是否已有类型化领域命令；缺失时只补 M4 必需的最小命令与 Core 测试，UI 不得直接修改 Domain；
- 导入预览、正式 Workspace、UI 状态和 Autosave 状态保持分层；
- 独立原型只作视觉与交互参考，不复制其 standalone state。
- React View 只能发送 Studio intents、读取 selectors；不得直接调用 Repository、Autosave、Importer、Core command 或 Redux slice action；
- 先完成 M4-A 的 Core 命令和 Studio Runtime 契约，再开始页面实现。

## 视觉方向

- 地图与日程双向联动是后续核心体验；
- 简单、直观、少技术术语、渐进披露；
- 首页按“试用示例、和 AI 一起规划、导入已有行程”组织，不把文件格式或 Schema 当作用户首先要做的选择；
- AI 引导用两个有明确目的和下一步的阶段卡片：先商讨可读方案，再在同一个 AI 对话中生成 TripSpec；
- 日程是 M4 主表面，布局为 M5 预留可缩放地图区、Inspector 与 Context Dock；
- 避免后台仪表盘和“AI 行程审核”首页；
- 电脑端规划优先，手机 P0 可清晰打开和查看。

## 交付

- 首页三路径、示例，以及可随时退出的两阶段 AI 引导；
- 中英文“商讨行程”提示词与“生成 TripSpec”指令，从 `@slothtrip/prompts` 单一来源读取；
- 提示词复制成功/失败反馈，以及阶段 2 回到文件/粘贴导入的明确出口；
- 官方修复提示词；
- JSON/YAML 文件导入和结构化内容粘贴；
- 严格单一 Markdown 代码围栏清理，以及 token-aware BOM/comment/trailing-comma 等无歧义 repair；
- 每项 repair 可见并保持原文行列映射；歧义输入 blocked；
- conformant/recovered/blocked 导入预览与原子提交；
- Plan View、日期导航、日程、交通段与项目详情；
- 候选池、预算、来源、预约、付款和保护状态；
- 已确认/参考/估算/待确认的保守展示映射，且与付款、预约、保护、route status 和时间精度并存；
- 上下文 Issue 与问题中心；
- dnd-kit 排序、跨日移动、候选加入/退回及非拖拽替代操作；
- Undo/Redo UI、保存状态、刷新恢复、JSON 导出；
- 响应式基础、Component 与 Playwright 测试。

## 强制规则

- 只使用一份 Workspace 领域状态；Map/Plan 不得复制业务状态；
- 不硬编码清远为唯一业务路径；
- Issue 从统一模型读取，Fatal 不可绕过；
- 粘贴内容与文件导入使用相同安全限制；
- 不用正则删除注释、替换 URL/字符串或猜测智能引号；
- 不调用模型，不实现任意自然语言解析；
- 不打开、读取或推断外部 AI 对话状态，不发送旅行资料；进入阶段 2 只代表用户主动确认继续；
- 不让 AI 引导阻塞已有文件、粘贴内容或本地草稿入口；
- Map Mode 暂无地图时不能阻塞产品；
- 不引入实时 Provider；
- 不提前实现完整 Diff、复杂 A/B 分支或手机导出；
- 拖拽必须有键盘、菜单或按钮替代。

## E2E 退出流程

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

全过程不依赖在线地图。完成后运行完整 unit、component、E2E、`pnpm check` 与 `pnpm build`，再执行里程碑审查。

另有一条不访问外部 AI 的引导 E2E：

```text
进入首页
→ 选择“和 AI 一起规划”
→ 复制阶段 1 商讨提示词
→ 用户主动进入阶段 2
→ 验证“同一个 AI 对话”提示并复制生成指令
→ 返回导入入口
→ 粘贴测试 TripSpec
→ 进入隔离 Preview
```

该测试只证明 Studio 内引导、复制内容和导入衔接正确，不模拟或宣称外部 AI 已完成工作。

M4-A—M4-F 每个独立阶段都必须先验证、再提交；M4 未通过双轴审查前不得进入 M5。
