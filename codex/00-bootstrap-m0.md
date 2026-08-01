# Codex Prompt 00 — SlothTrip M0 仓库初始化

你正在初始化 SlothTrip 仓库。只执行 P0 开发计划中的 **M0：仓库与契约**，不要实现 M1 或更后的业务功能。

## 先阅读

按顺序完整阅读：

1. `docs/slothtrip-prd-v0.2-architecture-ready.md`
2. `docs/slothtrip-technical-research-selection-v0.1.md`
3. `docs/slothtrip-system-architecture-v0.1.md`
4. `planning/slothtrip-p0-devplan-v0.1.md`
5. `schema/tripspec.schema.v1.1.0.json`
6. `docs/schema-1.0-to-1.1-migration.md`
7. `examples/qingyuan-3d2n.v1.1.0.sample.json`

在开始修改前，输出一份简洁的实施计划，列出 M0 子任务、依赖和预期文件。不要重新讨论产品方向。

## 本轮范围

完成：

- T0.1 仓库初始化；
- T0.2 质量工具链；
- T0.3 Schema 1.1.0 包；
- T0.4 官方提示词包；
- T0.5 Fixtures；
- T0.6 CI。

## 技术约束

- Node.js 22 LTS（至少 22.12）；
- pnpm 10，并在根 `package.json` 的 `packageManager` 中固定实际使用的完整版本；
- pnpm workspace；
- TypeScript strict；
- ESM；
- React 19 + Vite；
- 不使用 Next.js；
- 不使用 Turborepo；
- Vitest；
- React Testing Library 基础配置；
- Playwright smoke 骨架；
- ESLint flat config；
- Prettier；
- Ajv 2020 strict mode + `ajv-formats`；
- `yaml`；
- 包名使用 `@slothtrip/*`。
- 根 `package.json` 必须声明与上述 Node.js、pnpm 约束一致的 `engines`。

仓库目标结构：

```text
apps/studio
packages/schema
packages/core
packages/importer
packages/map-provider
packages/storage
packages/prompts
packages/test-fixtures
examples
docs
tooling
```

## Schema 包要求

`@slothtrip/schema` 必须包含：

- Schema 1.1.0 JSON；
- Schema 版本常量；
- TypeScript DTO 类型；
- Ajv validator factory；
- `ajv-formats` 初始化（至少启用 Schema 使用的 `date`、`date-time` 和 `uri`）；
- 1.0.0 → 1.1.0 migration 接口与实现；
- 清远示例与最小示例校验测试。

不得：

- 关闭 Ajv strict；
- 使用 `removeAdditional`；
- 删除合法未知 extensions；
- 依赖 React、Redux、Dexie 或地图 SDK。

## Prompts 包要求

建立：

- 中文首次生成提示词；
- 英文首次生成提示词；
- 导入错误修复提示词模板；
- Prompt metadata；
- 统一导出 API。

Studio 和未来 README 必须可以从同一源读取提示词。

## Fixtures 要求

按开发计划建立 valid、migrations、recoverable、confirm-required、fatal、round-trip 分类。Fixture 不要求本轮拥有完整 Importer 行为，但应能被 Schema 测试或清单测试验证。

## Studio 范围

本轮只建立：

- Vite + React + TypeScript；
- 最小可启动页面；
- 简单显示 TripSpec、当前 Schema 版本和“开发中”。

不要：

- 实现产品设计稿；
- 硬编码行程编排；
- 接地图；
- 接 Dexie；
- 写假导入；
- 写 P1 功能。

## 根命令

至少提供：

```bash
pnpm dev
pnpm build
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test
pnpm test:unit
pnpm test:e2e
pnpm check
```

`pnpm check` 至少聚合 format check、lint、typecheck 和 unit tests。

## CI

建立 GitHub Actions，执行：

```bash
pnpm install --frozen-lockfile
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test:unit
pnpm build
```

## 工作方式

- 一次完成一个子任务；
- 每个子任务完成后运行相关测试；
- 不进行无关重构；
- 不自行增加产品功能；
- 不隐藏失败；
- 遇到文档冲突时记录阻塞，不自行扩展范围；
- 确保 Windows、macOS、Linux 下脚本不依赖 Bash 特性，除非只用于 CI。

## 最终必须执行

```bash
pnpm install
pnpm check
pnpm build
```

Playwright smoke test若需要浏览器安装，请报告所需命令与实际运行结果。

## 最终回复格式

1. 已完成子任务；
2. 新增/修改文件；
3. 关键实现决策；
4. 实际运行的命令和结果；
5. 未完成项；
6. 风险或阻塞；
7. M0 是否达到退出标准。

不要声称 M1 已开始。
