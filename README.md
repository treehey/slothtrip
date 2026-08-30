# SlothTrip

SlothTrip Studio 是一个地图与日程双向联动的可视化行程编排 Web 应用：用户可以打开示例、导入文件或粘贴结构化行程，在地图与时间线中看清、调整并无损导出计划。

产品品牌为 **SlothTrip**，**TripSpec** 是底层开放文件契约。示例、手动编排和 TripSpec 导入都可以进入工作区；外部 AI 是可选的高效输入来源，不是使用产品的前提。

## 当前状态

**M3（本地持久化）已通过最终验收，M4 实施方案已就绪。** M2 的纯领域 Workspace、DTO Mapper、不变量、编辑命令、Undo/Redo、交通失效、候选关系、导出门禁和往返验证均已就绪；M3 已覆盖 Dexie/内存 Repository、事务、自动保存、刷新恢复与降级。当前权威状态见 [M3 审查记录](docs/milestone-reviews/m3.md)，下一步按 [M4 Studio Shell 执行方案](planning/m4-studio-shell-execution-plan.md) 从 M4-A 开始。

开工入口见 [START-HERE.md](START-HERE.md)，文档地图与权威边界见 [docs/README.md](docs/README.md)。

当前产品规范是 [PRD v0.3.2 — Human × Agent Visual Planning](docs/slothtrip-prd-v0.3.2-human-agent-visual-planning.md)，当前实施计划是 [P0 开发计划 v0.4](planning/slothtrip-p0-devplan-v0.4.md)。两者保留现有 Schema、架构与 M0–M3，并收紧整文件往返/安全重导入、可靠性展示和 Today / Next 的阶段边界。

## 目录

```text
CONTEXT.md    当前产品与领域统一语言
codex/       分里程碑实施与审查提示词
docs/        当前 PRD、架构、技术选型、迁移说明及历史归档
examples/    Schema 1.1.0 官方示例
planning/    P0 开发计划与机器可读任务板
prototype/   可直接预览的交互原型
schema/      TripSpec Schema 1.1.0 与校验记录
```

M0 已按架构建立 `apps/`、`packages/`、`tooling/`、工作区配置和 CI。

## 开始开发

1. 使用 Node.js 22 LTS（至少 22.12）和 pnpm 10。
2. 完整阅读 [START-HERE.md](START-HERE.md) 指定的规范源。
3. 查看已通过的 [M2 审查记录](docs/milestone-reviews/m2.md)。
4. 查阅 [M3 审查记录](docs/milestone-reviews/m3.md)，然后按 [M4 Studio Shell 执行方案](planning/m4-studio-shell-execution-plan.md) 实施 M4-A—M4-F。

## 开发环境

项目已建立 pnpm workspace、Schema、Core、Importer、官方提示词、测试 fixtures、最小 Studio 壳和 CI。需要 Node.js 22.12+（22.x）与 pnpm 10：

```bash
pnpm install
pnpm check
pnpm build
```

常用命令还包括 `pnpm dev`、`pnpm test:unit` 和 `pnpm test:e2e`。M1 生成隔离的 `ImportPreview`；M2 在纯领域层提供编辑命令、Undo/Redo 与导出；M3 提供本地持久化。地图工作台和 UI 编排仍属于后续里程碑。

## 原型

原型是交互和视觉参考，不是生产代码或数据契约。预览方法与目录说明见 [prototype/README.md](prototype/README.md)；地图优先版本见 [prototype/map-first-v0.2](prototype/map-first-v0.2/README.md)。

## 历史资料

早期需求探索、Schema v1 草案和重复交付包已移入 `docs/archive/`。它们只用于追溯决策，发生冲突时不得覆盖当前规范源。
