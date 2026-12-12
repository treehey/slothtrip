# SlothTrip

SlothTrip Studio 是一个在浏览器里编排行程的本地应用。可以试用清远示例，或导入 TripSpec 文件，在时间线和地点清单中调整计划，再下载 JSON。

产品品牌为 **SlothTrip**，**TripSpec** 是底层开放文件契约。示例、手动编排和 TripSpec 导入都可以进入工作区；外部 AI 是可选的高效输入来源，不是使用产品的前提。

## 当前状态

**本地工作台已可用。** 2026-12-12 在 `rescue/studio` 完成 M4 本地验收。查看 [验收记录](docs/milestone-reviews/m4.md) 和 [执行记录](codex/m4-execution.md)。地图、在线路线和跨设备同步尚未提供。

在 Windows 上双击仓库根目录的 **启动 SlothTrip.cmd**，或运行 `pnpm start`，打开 [本地工作台](http://127.0.0.1:5189/)。首次安装见下文。启动窗口需要保持打开。源码启动和便携包使用同一地址。`pnpm dev` 用于开发，端口可能不同。

点击日程可编辑，拖动手柄或使用详情里的上下箭头和日期菜单可移动项目。保存状态显示「已保存到本机」后，在同一浏览器刷新可以继续。切换浏览器或地址前请导出 JSON。导入替换前的草稿可从「历史版本」找回。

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
4. 查阅 [M4 审查记录](docs/milestone-reviews/m4.md)，先复现当前操作，再根据任务决定改动范围。

## 开发环境

项目已建立 pnpm workspace、Schema、Core、Importer、官方提示词、测试 fixtures、Studio 工作台和 CI。需要 Node.js 22.12+（22.x）与 pnpm 10：

```bash
pnpm install --frozen-lockfile
pnpm check
pnpm build
```

常用命令还包括 `pnpm dev`、`pnpm test:unit` 和 `pnpm test:e2e`。M1 生成隔离的 `ImportPreview`；M2 在纯领域层提供编辑命令、Undo/Redo 与导出；M3 提供本地持久化。M4 将这些能力接入真实页面。先构建再运行浏览器测试，避免测到旧产物。

### 打包本地版

Windows 安装 PowerShell 7 后，在仓库根目录运行 `pnpm package:local`。生成的 `dist/SlothTrip.zip` 只含本地服务、启动脚本、使用说明和编译产物。在装有 Node.js 22 的电脑上解压后双击 `启动 SlothTrip.cmd` 即可。草稿保存在当前浏览器，压缩包不包含个人数据。

## 原型

原型是交互和视觉参考，不是生产代码或数据契约。预览方法与目录说明见 [prototype/README.md](prototype/README.md)；地图优先版本见 [prototype/map-first-v0.2](prototype/map-first-v0.2/README.md)。

## 历史资料

早期需求探索、Schema v1 草案和重复交付包已移入 `docs/archive/`。它们只用于追溯决策，发生冲突时不得覆盖当前规范源。
