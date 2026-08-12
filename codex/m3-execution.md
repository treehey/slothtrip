# M3 本地持久化执行记录

> 状态：PASS（最终验收提交：`2d98d9b fix(storage): close final M3 consistency gaps`）
>
> 分支：`codex/m3-local-storage`
>
> 基线：`7b8942f`（M2 已通过）；候选链：`f66da8a` → `778e283` → `c41ea6a` → `03db89a` → `37b481e` → `af79287` → `a1d3eef` → `275582a` → `19a99e4` → `b76f7ae` → `17717b3` → `1095896` → `2d98d9b`

## 决策记录

- `@slothtrip/storage` 只依赖 `@slothtrip/core` 和 Dexie；不引入 React、Redux、地图或 Provider SDK。
- Dexie schema 为 v1 → v2 → v3 → v4 → v5 → v6：v2 回填旧 Workspace，v3 规范化索引时间，v4 对旧坏时间中止打开，v5 稳定去重旧 provider cache，v6 建立唯一复合索引。
- 所有公共边界进行 `structuredClone`，并以 `StorageResult` 返回结构化失败；Repository 的 Dexie/Memory 行为有合同测试。
- 导入提交在单一读写 transaction 内处理旧 Workspace 快照、新 Workspace、Preview `committed`、`recentWorkspaceId` 与 retention；六个失败注入点（含 `before-retention`）均回滚。
- `clearWorkspace` 原子删除 Workspace、关联 Snapshots 和 matching recency；restore 先生成 `before_restore` 快照；Preview 原文只存 256 KiB 上限的 UTF-8 文本，committed Preview 为不可重开的终态。
- provider cache 同时保证 `id` 主键和 `[providerId+requestFingerprint]` 唯一性；读/过期清理/保存均处于单一 transaction，Memory 使用无歧义 JSON tuple identity。
- `snapshotRetention` 至少为 1；Dexie/Memory 以 `createdAt` 后 UTF-16 code-unit `id` 的严格总序裁剪，并以统一 newest-first 总序公开快照列表。
- Autosave 750ms debounce，支持 pagehide/hidden flush；single-flight drain 避免旧慢写覆盖新写，dispose 不启动后继 save；Memory 成功只报告 unsaved，不报告 durable saved。
- Runtime warm shadow 以五表 readonly transaction 水合；每次 durable mutation 后精确重同步。单一 operation queue、trace journal 和原子 replay 保证同一 session 的 failover 连续性；初始/运行中 export 失败不会隐藏仍可读的 Dexie 或切到陈旧 shadow。
- 运行时 session 连续性不等同于跨 tab 同步：唯一索引与 transaction 保障多连接数据完整性，但 M3 不承诺实时同步、冲突解决、Dexie Observable 或 BroadcastChannel。

## 最终验证

| 命令 / 范围                                         | 结果                                   |
| --------------------------------------------------- | -------------------------------------- |
| Storage + Probe 目标 Vitest                         | PASS：2 files / 92 tests               |
| `pnpm.cmd exec vitest run --maxWorkers=1`           | PASS：15 files / 188 tests             |
| 全仓 `pnpm.cmd typecheck`                           | PASS：9 个 workspace 中 8 个可检查项目 |
| `pnpm.cmd lint`                                     | PASS                                   |
| `pnpm.cmd build`                                    | PASS：含 Studio Vite 生产构建          |
| Playwright Chromium `apps/studio/e2e/smoke.spec.ts` | PASS：2/2，含 refresh restore          |
| 相关 Prettier / `git diff --check`                  | PASS                                   |

## 历史诊断与最终处理

- 复验依次暴露并解决了 Snapshot restore 断言、Autosave 紧邻 flush、Memory/Dexie clone/TTL parity、导入 Preview 确认/终态、runtime failover shadow/journal、初始 export、snapshot retention、跨连接 recent/restore/provider cache、以及 Unicode snapshot tie-break 的一致性问题。
- 跨连接审查还发现无注入 injector 被 `await` 的 resolved Promise 会让 Dexie transaction 无故让步；helper 和所有 transaction seam 已改为仅在实际 Promise 存在时 `Dexie.waitFor` / await，跨连接回归使用 `Dexie.ignoreTransaction` 逃离旧 PSD。
- 这些问题均已由最终 Storage+Probe 和全量 Vitest 门禁复验通过，不再是待复验项。

## 环境与限制

- Windows 环境使用 `pnpm.cmd`；历史受限工作树的 esbuild Access denied 是运行环境限制，最终验收已在可访问环境完整执行。
- File System Access API 未实现：它是 M3 可选增强，不是保存或导出闭环前提。

## 结论

M3 退出标准通过，可开始 M4；不得把 M5 地图、Provider SDK、真实 AI 或部署提前带入 M4。
