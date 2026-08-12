# M3 本地持久化执行记录

> 状态：最终 Standards 复审发现 4 项持久化边界缺口，修复待独立复验
>
> 分支：`codex/m3-local-storage`
>
> 基线：`7b8942f`（M2 已通过）；候选链：`f66da8a` → `778e283`

## 决策记录

- `@slothtrip/storage` 只依赖 `@slothtrip/core` 和 Dexie；不引入 React、Redux、地图或 Provider SDK。
- Dexie schema 明确为 v1 → v2 → v3 → v4：v2 回填旧 Workspace 的 `ignoredIssueFingerprints`，v3 规范化历史索引时间；v4 对旧坏时间中止打开（不修改原库）。公开写入边界拒绝非法索引时间，避免 Dexie 比较与内存 TTL 漂移。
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
- `createStorage()` 打开 Dexie 后先水合完整的五表 Memory shadow，并在每次仓储写入先在 shadow 执行、Dexie 成功后保留同步结果；quota/unavailable 时直接在完整 shadow 上重放本次写入并切换 `kind: "memory"` / `runtimeFailure`，仍把原始 durable `StorageError` 返回。shadow 水合或同步失败会返回结构化错误，绝不静默构造不完整的 durable backend。任意 `workspaces.save` 不擅自改写 recent identity；既有 `recentWorkspaceId` 会随 shadow 保留，`commitImport` 仍是设置 recent 的唯一仓储路径。
- `snapshots.create` 的 put 与 retention 裁剪均处于同一个 Dexie transaction；`before-create-retention` 失败会完全回滚，和 Memory 的 clone-and-swap 保持同一原子契约。
- Playwright 探针只接受 `e2e-m3-*` 数据库名参数，正常产品路径不创建数据；它仅验证仓储 refresh restore，不提供 M4 工作台能力。

## 已执行验证

| 命令                                                          | 结果                                                                        |
| ------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `pnpm.cmd test:unit -- packages/storage/src/storage.test.ts`  | PASS：14 files / 140 tests（Vitest include 同时执行全量单测）               |
| `pnpm.cmd check`                                              | PASS：LF checkout 原样运行，format/lint/typecheck/14 files 140 tests 全通过 |
| `pnpm.cmd lint`                                               | PASS                                                                        |
| `pnpm.cmd typecheck`                                          | PASS：全部 8 个可构建 workspace                                             |
| `pnpm.cmd build`                                              | PASS：全部 workspace；Studio Vite 生产构建成功                              |
| `pnpm.cmd exec playwright test apps/studio/e2e/smoke.spec.ts` | PASS：Chromium 2 tests，包含真实刷新恢复                                    |
| `git diff --check`                                            | PASS                                                                        |

## 独立复验反馈与修复

- 独立运行候选 `f66da8a` 的 storage 测试发现 Snapshot restore 断言错误：`arrayContaining` 的元素必须是 `expect.objectContaining`，而不是不完整普通对象。已改成嵌套 `objectContaining`，保留 `before_restore` 的完整行为验证。
- 同时将 Dexie Snapshot restore 的 retention 裁剪移动到同一 transaction，并通过 `before-restore-retention` 失败注入验证恢复、`before_restore` snapshot 和 retention 一起回滚。
- 追加修复覆盖：Autosave 逆序完成时的串行最新写入、Memory/Dexie structured-clone 失败 parity、UTC offset TTL 合同、Snapshot operation 标签和 v3 迁移。
- Spec 复核追加覆盖：recovered Preview 的精确 repair/issue 确认、conformant 的空确认集、伪造 committed Preview 防御、运行时 quota failover 后的内存继续编辑与未持久状态。
- 第二次独立运行结果为 136 passed / 2 failed：一处是恢复 rollback 测试遗留的 `snapshot.create` 标签断言，已更新为实现契约 `snapshot.restore`；另一处暴露紧邻失败时 `flush()` 仅等待正在清理的 drain、丢失新 schedule 的竞态。现在使用 `lastAttemptedGeneration` 协调后继显式 flush：仅在写入开始后出现新的 generation 时才启动下一 drain，避免同一失败无限重试；新增确定性回归测试覆盖这个 cleanup 窗口。
- 最终 Standards 复审指出 runtime fallback 只覆盖 workspace、未保留 recency、坏 timestamp 仍有后端漂移、Dexie snapshot create 非原子。已改为 warm shadow + 通用写入代理；新增 recent/preview/commitImport warm-shadow 故障契约、非 Workspace 写入降级、非法 timestamp 公开边界与 v3→v4 migration、以及两后端 snapshot create retention 回滚测试。

此前门禁 PASS 均来自 `37b481e` 前的主任务复验；本次最终 Standards 修订完成后必须重新独立运行，当前记录不将其延伸为新改动的通过。

当前受限环境已尝试 `pnpm.cmd test:unit -- packages/storage/src/storage.test.ts`，但 esbuild 在读取工作树上级目录、加载 `vitest.config.ts` 前收到 Access denied；0 个断言执行。Storage/Studio typecheck、Storage ESLint、Prettier 和 `git diff --check` 在本轮通过。

## 历史总门禁复验（`37b481e` 前）

| 命令             | 实际结果与证据                                                                                                                                                                                      |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm.cmd check` | PASS：从提交 `03db89a` 创建 `core.autocrlf=false` 的临时 LF checkout，离线冻结安装后原样执行；Prettier、ESLint、全部 workspace typecheck、14 files / 140 tests 全通过。此结果不覆盖本轮未复验改动。 |

## 环境与限制

- 此 Windows 环境的 `pnpm.ps1` 被执行策略禁用；所有命令使用同一安装的 `pnpm.cmd`，并可复现执行。
- 初始 `pnpm add` 重写了整个 lockfile 的引号/空行格式。已恢复基线格式并手工保留仅 `dexie@4.2.0`、`fake-indexeddb@6.2.5` 和相应 importer 条目；`pnpm.cmd install --frozen-lockfile --ignore-scripts` 已 PASS，lockfile diff 为 34 additions / 1 deletion。
- File System Access API 未实现：它在 M3 规范中是可选增强，不是保存或导出闭环前提。
