# M3 本地持久化执行记录

> 状态：最终人工复核发现 runtime fallback shadow 精确同步缺口，修复待独立复验
>
> 分支：`codex/m3-local-storage`
>
> 基线：`7b8942f`（M2 已通过）；候选链：`f66da8a` → `778e283` → `c41ea6a` → `03db89a` → `37b481e` → `af79287`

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
- `createStorage()` 打开 Dexie 后先用覆盖五表的单一 readonly transaction 水合完整 Memory shadow；每次 Dexie mutation 成功后从同一类事务全量导出并原子重水合 shadow，避免实例各自的 `now()` / snapshot sequence 造成已持久状态漂移。Runtime backend 将每个公开 read/mutation、failover、导出和 Memory clone-and-swap 纳入同一 operation queue，避免已开始的 read 与后来写入的重同步交错并错误切到旧 shadow。quota/unavailable 时只在 `fallbackReady` 的精确 shadow 上重放本次操作并切换 `kind: "memory"` / `runtimeFailure`，仍把原始 durable `StorageError` 返回。重同步失败不改变已成功 durable mutation 的结果，但会公开 `fallbackReady: false` 和 `fallbackError`，并拒绝切换到陈旧内存；后续成功重同步可恢复降级能力。初始 export 若为 quota/unavailable 则关闭不可安全读取的 Dexie 并返回带 `unavailableReason` 的 Memory；普通 operation 型 export/hydrate 错误仍保留可读 Dexie，不会返回空 Memory 或隐藏持久数据。
- Autosave `dispose()` 是取消后续动作的终止边界：清除 timer 和 pending，底层已发出的 save 可自然完成但结果被忽略；dispose 后不会启动下一次 save 或发送状态通知。
- `snapshots.create` 的 put 与 retention 裁剪均处于同一个 Dexie transaction；`before-create-retention` 失败会完全回滚，和 Memory 的 clone-and-swap 保持同一原子契约。
- Playwright 探针只接受 `e2e-m3-*` 数据库名参数，正常产品路径不创建数据；它仅验证仓储 refresh restore，不提供 M4 工作台能力。

## 已执行验证

| 命令                                                          | 最终独立验收结果                              |
| ------------------------------------------------------------- | --------------------------------------------- |
| `pnpm.cmd format:check`                                       | PASS                                          |
| `pnpm.cmd lint`                                               | PASS                                          |
| `pnpm.cmd typecheck`                                          | PASS：9 个 workspace 中 8 个可检查项目        |
| `pnpm.cmd exec vitest run --maxWorkers=1`                     | PASS：14 files / 148 tests                    |
| `pnpm.cmd build`                                              | PASS：全部 workspace，含 Studio Vite 生产构建 |
| `pnpm.cmd exec playwright test apps/studio/e2e/smoke.spec.ts` | PASS：Chromium 2/2，包含 refresh restore      |
| `git diff --check`                                            | PASS                                          |

## 独立复验反馈与修复

- 独立运行候选 `f66da8a` 的 storage 测试发现 Snapshot restore 断言错误：`arrayContaining` 的元素必须是 `expect.objectContaining`，而不是不完整普通对象。已改成嵌套 `objectContaining`，保留 `before_restore` 的完整行为验证。
- 同时将 Dexie Snapshot restore 的 retention 裁剪移动到同一 transaction，并通过 `before-restore-retention` 失败注入验证恢复、`before_restore` snapshot 和 retention 一起回滚。
- 追加修复覆盖：Autosave 逆序完成时的串行最新写入、Memory/Dexie structured-clone 失败 parity、UTC offset TTL 合同、Snapshot operation 标签和 v3 迁移。
- Spec 复核追加覆盖：recovered Preview 的精确 repair/issue 确认、conformant 的空确认集、伪造 committed Preview 防御、运行时 quota failover 后的内存继续编辑与未持久状态。
- 第二次独立运行结果为 136 passed / 2 failed：一处是恢复 rollback 测试遗留的 `snapshot.create` 标签断言，已更新为实现契约 `snapshot.restore`；另一处暴露紧邻失败时 `flush()` 仅等待正在清理的 drain、丢失新 schedule 的竞态。现在使用 `lastAttemptedGeneration` 协调后继显式 flush：仅在写入开始后出现新的 generation 时才启动下一 drain，避免同一失败无限重试；新增确定性回归测试覆盖这个 cleanup 窗口。
- 最终 Standards 复审指出 runtime fallback 只覆盖 workspace、未保留 recency、坏 timestamp 仍有后端漂移、Dexie snapshot create 非原子。已改为 warm shadow + 通用写入代理；新增 recent/preview/commitImport warm-shadow 故障契约、非 Workspace 写入降级、非法 timestamp 公开边界与 v3→v4 migration、以及两后端 snapshot create retention 回滚测试。
- 最终人工复核发现 warm shadow 预演在 Dexie 成功时没有按 durable 状态回写，因两个 storage 实例的 `now()` / snapshot sequence 不同会产生状态漂移。已改为每次 durable mutation 成功后的 Dexie export + Memory hydrate；新增递增时间下 commitImport/restore 后读取切换的精确状态对比，以及初始 shadow export 故障时继续可读 Dexie、后续重同步恢复安全降级的测试。
- 双轴最终复审追加：五表 export 改为单一 readonly transaction；Runtime mutation/export/hydrate 进入统一队列，read 等待队列后再访问 durable 或触发 failover；初始 export 的 unavailable/quota 走立即 Memory 分流。新增受控 export 阻塞下的跨表 setting/workspace 并发写入与 read-failover 一致性测试。另补 Autosave dispose 时 in-flight save 的取消语义回归测试。
- 最终 Spec 复审发现 read 仅等待 mutation tail 后会脱锁，仍可与随后写入的 durable success/resynchronize 交错并切到旧 shadow。现将 read 也入同一 operation queue，且以异步操作故障注入覆盖“读先阻塞、写入排队、读 unavailable 后切换、写入仍必须保留”的确定性顺序；待独立复跑该新增回归。

当前受限工作树已尝试 `pnpm.cmd test:unit -- packages/storage/src/storage.test.ts`，但 esbuild 在加载 `vitest.config.ts` 前读取工作树上级目录时收到 Access denied，未执行任何断言。Storage/Studio typecheck、Storage ESLint、Prettier 和 `git diff --check` 已在本轮通过。

## 最终独立验收

- 在 `core.autocrlf=false` 的干净临时检出、精确提交 `af79287` 上完成；该验收发生在本轮 shadow 精确同步修复前，不能延伸为当前改动的 PASS。
- 原样 `pnpm.cmd check` 的 format 阶段通过；随后 lint 一度因本工作环境遗留的 4 个空闲 Node 测试进程触发原生 OOM。精确清理这些进程后，按顺序运行的 format、lint、typecheck、Vitest、build 与 Playwright 门禁全部通过；这是环境资源干扰，不是 lint 或断言失败。
- 本受限工作树此前 Vitest 配置加载的 Access denied 不影响上述独立验收结论。

## 环境与限制

- 此 Windows 环境的 `pnpm.ps1` 被执行策略禁用；所有命令使用同一安装的 `pnpm.cmd`，并可复现执行。
- 初始 `pnpm add` 重写了整个 lockfile 的引号/空行格式。已恢复基线格式并手工保留仅 `dexie@4.2.0`、`fake-indexeddb@6.2.5` 和相应 importer 条目；`pnpm.cmd install --frozen-lockfile --ignore-scripts` 已 PASS，lockfile diff 为 34 additions / 1 deletion。
- File System Access API 未实现：它在 M3 规范中是可选增强，不是保存或导出闭环前提。
