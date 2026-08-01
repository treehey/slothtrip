# SlothTrip 开工入口

## 当前状态

产品需求、技术选型、系统架构、Schema 1.1.0 和 P0 开发计划已经完成并整理为单一入口。Schema 已使用 Ajv 2020 strict mode 与 `ajv-formats` 重新编译，官方示例校验通过。M0 已完成本地实现与验证，GitHub Actions 等待首次远程推送。

> M0 已在本地通过。请先完成远程 CI 与 [M0 里程碑审查](docs/milestone-reviews/m0.md)，然后才可以开始 M1。

## 使用方法

1. 在本目录打开 Codex；
2. 阅读 `README.md` 和 `docs/README.md`；
3. 查看 [M0 审查记录](docs/milestone-reviews/m0.md)；
4. 首次推送后确认 `pnpm check`、`pnpm build` 和 GitHub Actions；
5. 运行 `codex/milestone-review.md` 更新里程碑审查；
6. 仅在审查通过后执行 `codex/01-import-m1.md`；
7. 后续严格按编号推进。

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

## 第一轮完成标准

M0 完成时应该只有：

- 可编译仓库；
- Schema 包；
- Prompts 包；
- Fixtures；
- 工具链；
- CI；
- Studio 空壳。

不应该已有：

- 假地图；
- 假导入流程；
- 硬编码清远业务页面；
- AI Diff；
- 后端；
- 实时地图 SDK；
- P1 功能。
