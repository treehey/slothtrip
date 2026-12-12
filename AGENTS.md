# SlothTrip · 从可运行的版本接手

先确认用户要改的工作树。看 `git status -sb`、`git worktree list --porcelain` 和最近一次改动目标模块的提交。分支名、任务板和首页探针各自只能证明一部分进度。

## 继续 Studio 时

- [开工入口](START-HERE.md) 和 [P0 记录](planning/p0-execution-log.md) 中的「待做」只描述该版本。先查当前树有没有 `codex/m4-execution.md`、`apps/studio/src/app/contracts.ts`、命令及其测试，再看 [M4 分段验收](planning/m4-studio-shell-execution-plan.md)。
- 恢复线索（2026-12-12）：规划提交 `dfa20d5` 后已有 7 个 M4-A 提交，末端 `e1a3970` 曾只存在于独立工作树。若仓库有该对象，用 `git log --oneline HEAD..e1a3970` 和 `git diff --stat HEAD...e1a3970` 确认差异。若对象不在，先查工作树和已有备份。对已移植或改写的代码按接口和测试核对，不因哈希不同重做。不要擅自重置、合并或清理工作树。
- 本地实现分支 `rescue/studio` 已含上述七个提交和 M4-B 至 M4-F。用 [M4 审查记录](docs/milestone-reviews/m4.md) 对照本树。只找到声明时，沿 `App.tsx`、`createStudioRuntime.ts` 和 `Plan.tsx` 检查用户操作是否真正接通。用无草稿启动、导入、编辑、自动保存、刷新恢复、导出后重新导入作为最短回归路径。
- 首选在项目根目录验证。`pnpm start` 使用 `http://127.0.0.1:5189/`，与本地包共享浏览器存储。浏览器测试用隔离上下文和 `e2e-m4-` 数据库，禁止替换用户草稿。覆盖存储失败、内存降级和退出释放订阅。

## 实现和验证

- Workspace 是唯一可编辑状态。Studio 通过 Core 命令和 selectors 读写，持久化沿用 M3。文件和粘贴走隔离预览，确认后才替换。外部 AI 引导可跳过，只复制提示词，不读取对话、不上传行程。P0 不引入在线地图、Provider 或跨版本自动合并。
- 用根 `package.json` 的 Node 与 pnpm 版本。出现 `@slothtrip/storage`、`fake-indexeddb/auto` 找不到时，先核对本树的 workspace 链接和锁文件，优先在隔离副本用 `pnpm install --frozen-lockfile` 复测。不要为修安装状态删测试、改接口或重写锁文件。
- `pnpm check` 先检查格式，然后执行 lint、类型检查和单测。若 Windows 突然出现大量格式错误，先对照 `.editorconfig` 的 LF 约定和 `git ls-files --eol`。用保留 Git 原始换行的副本分辨检出差异和实际违规，避免整库格式化或修改全局 Git 设置。
- 开发时先跑受影响的 Vitest 用例，阶段验收按 [M4 约定](codex/04-studio-plan-m4.md) 运行相关检查。单测只证明覆盖的行为。将验证命令、所在提交、剩余失败和下一条操作写回现有 M4 执行记录。结束独立工作树任务前明确交接提交位置和是否已进入目标分支。
