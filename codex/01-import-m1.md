# Codex Prompt 01 — SlothTrip M1 导入流水线

前置条件：M0 已通过人工审查，`pnpm check` 与 `pnpm build` 成功。

只执行 **M1：导入流水线**。不要开始领域编辑 UI、本地持久化或地图。

## 先阅读

- PRD 的容错导入、Issue、FR-03、FR-04、FR-05；
- 架构的导入状态机、Import API、安全限制和 Issue；
- P0 开发计划 M1；
- 所有 Fixtures。

## 交付

- 文件读取和 JSON/YAML 识别；
- 安全限制；
- Ajv error → TripIssue；
- 1.0.0 → 1.1.0 migration；
- 容错标准化；
- 业务语义校验；
- ImportPreview；
- 修复提示词生成；
- 完整 unit tests。

## 强制规则

- Preview 与正式 Workspace 隔离；
- 本轮不写 Dexie；
- 不静默重建 ID；
- 不删除 extensions；
- 不自动选择地点；
- 不自动断开引用；
- 不猜测跨午夜；
- Fatal/Recovered/Conformant 必须按文档区分；
- 导入摘要必须从同一个 Issue 列表聚合；
- Ajv 原始错误不能直接成为最终 UI 文案。

## 测试

必须覆盖所有 fixture 类别，尤其：

- invalid JSON/YAML；
- unsupported version；
- duplicate ID；
- invalid reference；
- missing coordinate；
- unknown CRS；
- candidate link mismatch；
- unknown extensions；
- file/object limits。

最终运行：

```bash
pnpm check
pnpm build
```

按 M0 相同格式汇报，并明确 M1 退出标准是否达成。
