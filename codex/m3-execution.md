# M3 本地持久化执行记录

> 状态：候选 `f66da8a` 经独立门禁发现回归，修复待复验
>
> 分支：`codex/m3-local-storage`
>
> 基线：`7b8942f`（M2 已通过）；候选：`f66da8a`

## 决策记录

- `@slothtrip/storage` 只依赖 `@slothtrip/core` 和 Dexie；不引入 React、Redux、地图或 Provider SDK。
- Dexie schema 明确为 v1 → v2 → v3：v2 回填旧 Workspace 的 `ignoredIssueFingerprints`，v3 将所有索引时间规范化为 UTC，避免 offset 时间与内存实现的 TTL 语义漂移。
- 所有公开仓储读取和写入都以 `structuredClone` 过边界，并以 `StorageResult` 返回结构化失败；不会把存储失败伪装成成功。
- 导入提交在单一读写 transaction 中处理旧工作区快照、新工作区、Preview `committed`、`recentWorkspaceId`；五个失败注入点均验证全部回滚。
- provider cache 主键仍为 `id`，读取按 `[providerId+requestFingerprint]` 复合索引；内存实现使用相同复合身份。快照保留按每个 workspace 独立执行。
- `clearWorkspace(id)` 是语义明确的原子清理：Workspace、其 Snapshots，以及指向它的 `recentWorkspaceId` 一并删除；`workspaces.remove(id)` 委托至此语义，避免遗留恢复入口。
- Snapshot restore 先写入 `before_restore` 后再替换工作区；导入的快照保留裁剪在同一个 Dexie transaction（内存的 clone-and-swap transaction）中完成，`before-retention` 失败也回滚四项导入写入。
- Import Preview 仅可持久化 `originalText`，由 `MAX_STORED_IMPORT_PREVIEW_TEXT_BYTES`（256 KiB）按 UTF-8 安全截断；不存任意 `originalDocument` 对象。
- `storageErrorToIssue()` 将配额/不可用/操作失败稳定映射为既有 `TripIssue` 契约；保存失败后内存工作区仍可编辑、导出。
- Autosave 默认保守地报告 `unsaved`；只有调用方显式传入 `durability: "durable"` 才会报告 `saved`。写入使用单飞 drain：新 generation 会在旧写完成后串行重写，旧的慢写不会覆盖最新工作区或提前报告 `saved`。
- `ImportCommitDecision` 的 `acceptedRepairIds` 与 `confirmedIssueIds` 是必填确认契约：recovered Preview 必须精确覆盖 repair 和全部 open issue id（未知、重复、缺失均拒绝），conformant 则要求两个空集合。Memory 与 Dexie 的所有公开操作均把 clone/存储异常转为 `StorageResult`；Snapshot 的 create/list/restore 具有独立 operation 标签。
- `importPreviews.save` 仅接收 blocked/recovered/conformant 输入，且运行时拒绝 forged `committed`；`committed` 只能由 import transaction 内部写入。
- `createStorage()` 在 Dexie 的 workspace 保存出现 quota/unavailable 时保留原始 `StorageError`，同时把最新 Workspace 转入 MemoryStorage，并暴露 `kind: "memory"` / `runtimeFailure`。调用方可将 Autosave durability 绑定为动态 backend 状态，后续内存保存只显示 `unsaved`。
- Playwright 探针只接受 `e2e-m3-*` 数据库名参数，正常产品路径不创建数据；它仅验证仓储 refresh restore，不提供 M4 工作台能力。

## 已执行验证

| 命令                                                          | 结果                                                                                   |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `pnpm.cmd --filter @slothtrip/storage typecheck`              | PASS                                                                                   |
| `pnpm.cmd test:unit -- packages/storage/src/storage.test.ts`  | 历史 PASS：14 files / 113 tests（在后续候选修订前；Vitest include 会同时执行全量单测） |
| `pnpm.cmd --filter @slothtrip/studio typecheck`               | PASS                                                                                   |
| `pnpm.cmd --filter @slothtrip/studio build`                   | 历史 PASS（在 StrictMode/候选修订前）                                                  |
| `pnpm.cmd exec playwright test apps/studio/e2e/smoke.spec.ts` | 历史 PASS：2 tests，包括刷新恢复（在 StrictMode/候选修订前）                           |
| `pnpm.cmd lint`                                               | PASS                                                                                   |
| `pnpm.cmd typecheck`                                          | PASS：全部 8 个可构建 workspace（候选修订前；storage 与 studio 随后再次 PASS）         |
| `git diff --check`                                            | PASS                                                                                   |

## 独立复验反馈与修复

- 独立运行候选 `f66da8a` 的 storage 测试发现 Snapshot restore 断言错误：`arrayContaining` 的元素必须是 `expect.objectContaining`，而不是不完整普通对象。已改成嵌套 `objectContaining`，保留 `before_restore` 的完整行为验证。
- 同时将 Dexie Snapshot restore 的 retention 裁剪移动到同一 transaction，并通过 `before-restore-retention` 失败注入验证恢复、`before_restore` snapshot 和 retention 一起回滚。
- 追加修复覆盖：Autosave 逆序完成时的串行最新写入、Memory/Dexie structured-clone 失败 parity、UTC offset TTL 合同、Snapshot operation 标签和 v3 迁移。
- Spec 复核追加覆盖：recovered Preview 的精确 repair/issue 确认、conformant 的空确认集、伪造 committed Preview 防御、运行时 quota failover 后的内存继续编辑与未持久状态。

## 当前环境阻断的门禁

| 命令                                                                 | 实际结果与证据                                                                                                                                                                         |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm.cmd check`                                                     | FAIL 于既有 84 个文件的全仓 `format:check`（覆盖未改的 Core、Importer、Schema、配置和 lockfile）；尚未运行到 lint/type/test 阶段。M3 改动文件已单独 Prettier 格式化。                  |
| `pnpm.cmd test:unit -- packages/storage/src/storage.test.ts`        | 最新尝试启动前 FAIL：esbuild 在加载 `vitest.config.ts` 时尝试读取工作树上级目录，被当前受限文件系统拒绝；未执行任何断言。独立环境已运行候选并发现/报告上述断言问题；最终修复待独立复验。 |
| `pnpm.cmd build`                                                     | 包级 TypeScript build 全通过；Studio Vite 在加载 `vite.config.ts` 前被同一上级目录读取限制阻断。环境切换前 Studio build 与 Playwright（2 tests）均 PASS。                              |
| `pnpm.cmd exec playwright test apps/studio/e2e/smoke.spec.ts`        | 当前环境的 `pnpm exec` 无法解析本地 `playwright` 二进制。StrictMode 生命周期修正后尚不能重跑；不得将旧结果延伸为此次改动后的通过。                                                     |
| `git add …; git commit -m "feat(storage): add M3 local persistence"` | 候选已由主任务在可访问环境提交为 `f66da8a`。当前修复仍待追加 commit。                                                                                                                  |

## 环境与限制

- 此 Windows 环境的 `pnpm.ps1` 被执行策略禁用；所有命令使用同一安装的 `pnpm.cmd`，并可复现执行。
- 初始 `pnpm add` 重写了整个 lockfile 的引号/空行格式。已恢复基线格式并手工保留仅 `dexie@4.2.0`、`fake-indexeddb@6.2.5` 和相应 importer 条目；`pnpm.cmd install --frozen-lockfile --ignore-scripts` 已 PASS，lockfile diff 为 34 additions / 1 deletion。
- File System Access API 未实现：它在 M3 规范中是可选增强，不是保存或导出闭环前提。
