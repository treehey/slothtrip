# SlothTrip 开工入口

## 当前状态

产品需求、技术选型、系统架构、Schema 1.1.0 和 P0 开发计划已经完成并整理为单一入口。M0 已完成仓库与契约，M1 已完成从不可信 JSON/YAML 到隔离 `ImportPreview` 的安全导入流水线。

> M1 里程碑审查已通过，可以开始 M2 工作区领域核心；M1 尚未实现正式导入提交。

## 使用方法

1. 在本目录打开 Codex；
2. 阅读 `README.md` 和 `docs/README.md`；
3. 查看 [M1 审查记录](docs/milestone-reviews/m1.md)；
4. 执行 `codex/02-domain-m2.md` 开始 M2；
5. 完成后运行 `codex/milestone-review.md` 更新里程碑审查；
6. 后续严格按编号推进。

不要一次把 M0—M7 全部交给 Codex。分阶段验收能够防止架构偏移、伪完成和大范围返工。

## 规范源与冲突处理

先按以下顺序阅读：

1. `docs/slothtrip-prd-v0.2-architecture-ready.md`
2. `docs/slothtrip-system-architecture-v0.1.md`
3. `planning/slothtrip-p0-devplan-v0.1.md`
4. `schema/tripspec.schema.v1.1.0.json`
5. `docs/slothtrip-technical-research-selection-v0.1.md`

权威性按问题类型划分：PRD 决定产品范围；Schema JSON 决定标准文件结构；架构决定领域语义和模块边界；开发计划决定实施顺序与退出标准；技术报告决定技术选型。详细规则见 `docs/README.md`。

`docs/archive/` 只用于追溯，永远不覆盖上述规范源。

## 当前里程碑边界

M1 已完成：

- JSON/YAML 安全解析与硬限制；
- Schema 1.0.0/1.1.0 校验和显式迁移；
- 容错标准化、业务语义校验和统一 Issue；
- `blocked / recovered / conformant` 隔离预览；
- 摘要和修复提示词生成。

M1 不包含：

- 写入 Workspace、Dexie 或 Redux；
- 领域编辑命令、Undo/Redo 或 Export；
- 导入 UI、地图或 Provider SDK；
- 自动调用 AI 或业务后端。
