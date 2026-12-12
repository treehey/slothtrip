# SlothTrip 文档地图

SlothTrip 是产品品牌；TripSpec 是开放行程文件格式与 Schema 名称。

本页定义当前开发应阅读的规范源、各文档的权威范围，以及历史材料的使用边界。

## 开工阅读顺序

| 顺序 | 文档                                                                                              | 负责回答                                 |
| ---: | ------------------------------------------------------------------------------------------------- | ---------------------------------------- |
|    1 | [PRD v0.3.2 — Human × Agent Visual Planning](slothtrip-prd-v0.3.2-human-agent-visual-planning.md) | 产品定位、P0/P1 能力边界和 M4 之后的体验 |
|    2 | [系统架构 v0.1](slothtrip-system-architecture-v0.1.md)                                            | 模块边界、数据流、领域语义和依赖方向     |
|    3 | [领域语言](../CONTEXT.md)                                                                         | Studio、Skill、往返、可靠性和保护术语    |
|    4 | [P0 开发计划 v0.4](../planning/slothtrip-p0-devplan-v0.4.md)                                      | M4–M7 任务、测试、退出标准和发布后 M8    |
|    5 | [Schema 1.1.0](../schema/tripspec.schema.v1.1.0.json)                                             | 标准文件可接受的机器可校验结构           |
|    6 | [技术选型 v0.1](slothtrip-technical-research-selection-v0.1.md)                                   | 技术栈、约束、风险和验证项               |
|    7 | [Schema 迁移说明](schema-1.0-to-1.1-migration.md)                                                 | 1.0.0 到 1.1.0 的兼容和默认值规则        |

当前实施状态见 [M4 审查记录](milestone-reviews/m4.md)。本地工作台已接入导入、编排、恢复和导出，地图联动尚未开始。

M4 的实施顺序、模块边界、测试矩阵和分阶段提交见 [M4 Studio Shell 执行方案](../planning/m4-studio-shell-execution-plan.md)。

## 权威边界

文档冲突不使用简单的“后一份覆盖前一份”，而按问题类型判断：

- 产品定位、优先级和 M4 之后的体验验收：PRD v0.3.2；
- 标准文件字段、类型和必填约束：Schema；
- 模块边界、领域语义和依赖：系统架构 v0.1；
- 产品与领域统一用词：`CONTEXT.md`；它解释术语，不覆盖 Schema 或系统架构；
- M0–M3 沿用已通过的里程碑记录，M4–M7 的实施顺序、任务验收和测试：P0 开发计划 v0.4；
- 库选择与技术风险：技术选型报告。

[PRD v0.3](slothtrip-prd-v0.3-visual-planning.md)、[PRD v0.2](slothtrip-prd-v0.2-architecture-ready.md)、[P0 开发计划 v0.2](../planning/slothtrip-p0-devplan-v0.2.md)与[P0 开发计划 v0.1](../planning/slothtrip-p0-devplan-v0.1.md)保留用于追溯，不再作为当前产品定位或 M4–M7 体验范围的入口。

若同一问题在同一权威范围内仍冲突，停止扩大实现范围，把它记录为阻塞项后再决策。

## 开工门禁

| 项目                            | 状态         | 证据                                                                                            |
| ------------------------------- | ------------ | ----------------------------------------------------------------------------------------------- |
| P0 产品方向与范围冻结           | 通过         | PRD v0.3.2                                                                                      |
| 架构与领域语义冻结              | 通过         | 系统架构 v0.1                                                                                   |
| Schema 1.1.0 严格编译与示例校验 | 通过         | `schema/schema-validation-result.json`                                                          |
| P0 任务、依赖、验收和测试拆分   | 通过         | P0 开发计划 v0.4                                                                                |
| 分阶段实施与审查入口            | 通过         | `codex/`                                                                                        |
| 可编译应用与依赖锁文件          | 通过         | M3 前序门禁：`pnpm check`、`pnpm build`                                                         |
| GitHub Actions CI               | 通过（M0）   | [GitHub Actions CI #30698474701](https://github.com/treehey/slothtrip/actions/runs/30698474701) |
| M1 导入流水线                   | 通过         | [M1 审查记录](milestone-reviews/m1.md)                                                          |
| M2 工作区领域核心               | 通过（本地） | [M2 审查记录](milestone-reviews/m2.md)                                                          |
| M3 本地持久化                   | 通过         | [M3 审查记录](milestone-reviews/m3.md)                                                          |
| M4 本地工作台                   | 通过（本地） | [M4 审查记录](milestone-reviews/m4.md)                                                          |

**M4 本地验收通过。** 验收提交为 `3d22440`，请在 [执行记录](../codex/m4-execution.md) 核对工作树。

## 研究材料

[ViaMate 竞品吸收清单](research/slothtrip-competitive-learning-viamate-v0.1.md)记录 v0.3.2 的产品输入、证据边界和独立性原则。研究材料用于解释决策，不是规范源，也不能覆盖上面的 PRD、Schema、架构或开发计划。

## 归档

[archive/](archive/) 中的文件不是当前规范源。归档保留了早期产品探索、旧 Schema 草案及整理前的重复交付包，便于追溯而不参与实现决策。
