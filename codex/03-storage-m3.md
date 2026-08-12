# Codex Prompt 03 — SlothTrip M3 本地持久化

前置条件：M2 退出标准通过。

只执行 **M3：本地持久化**。

## 交付

- Dexie 数据库和迁移；
- Repository 接口与实现；
- workspaces、snapshots、importPreviews、providerCache、settings（文档中的 `import_previews` / `provider_cache` 是逻辑蛇形名称；实际 Dexie object store 使用 camelCase）；
- 导入事务提交；
- Autosave；
- 刷新恢复；
- 过期数据清理；
- IndexedDB 不可用时内存降级；
- unit/integration/E2E tests。

## 强制规则

- 同一导入 transaction：旧 Workspace Snapshot、写入新 Workspace、Preview committed、最近 Workspace；
- 任一步失败回滚；
- Autosave 不增加 revision；
- Autosave 不进入 Undo；
- pagehide/visibilitychange 尝试 flush；
- 保存失败不能显示已保存；
- 内存工作区继续可编辑和导出；
- File System Access API 不作为必需路径。

最终运行 `pnpm check`、`pnpm build` 和相关 Playwright 测试。
