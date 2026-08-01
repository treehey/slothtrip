# Codex Prompt 02 — SlothTrip M2 工作区领域核心

前置条件：M1 退出标准通过。

只执行 **M2：工作区领域核心**。不要建设 Studio 页面、Dexie 或具体地图 SDK。

## 交付

- TripSpec DTO ↔ Workspace Domain Mapper；
- 规范化实体；
- 领域不变量；
- Selectors；
- 领域命令；
- 多步 Undo/Redo；
- 候选加入/退回关系；
- 交通段端点和 stale；
- 预算汇总；
- Export Pipeline；
- Round-trip tests。

## 强制规则

- 标准文件和 Workspace 双模型；
- 交通段文件层挂后一个 Item，Domain 层独立；
- 候选加入后保留 Candidate，并建立双向关系；
- 人工锁定 > 人工 > Provider > AI > Unknown；
- Provider 只产生 Suggestion；
- geometry 不进 Domain；
- UI 状态不进 Domain DTO；
- extensions 无损；
- 普通编辑不修改文件 revision；
- 成功导出发生变化的文件时 revision + 1；
- 导出失败不修改 revision。

## Undo/Redo

至少覆盖：

- 排序；
- 跨日移动；
- 字段修改；
- 候选加入；
- 候选退出；
- 地点确认；
- 应用路线建议；
- 人工交通。

默认 100 条，多步，执行新命令清空 redo。

## 测试

每个 Command 测试：

- 前置条件；
- 正向状态；
- inverse patches；
- 引用不变量；
- 预算/路线派生状态。

Round-trip 保留：

- stable IDs；
- sources；
- notes；
- expenses；
- booking；
- protection；
- extensions；
- candidate links；
- CRS。

最终运行 `pnpm check` 和 `pnpm build`。
