# SlothTrip

SlothTrip Studio 把收藏的攻略整理成一份可以动手调整的旅行草图。先看每天去哪、哪几站必去，再慢慢补时间和花费。行程保存在本机浏览器。

## 从攻略开始

1. 在首页点「整理我的攻略」。文字攻略可以合并粘贴，补一句天数和偏好，再复制给常用的 AI。只有截图时选「攻略截图」，把复制的要求和图片一起发给能看图的 AI。Studio 不读取你的对话或图片，也不会自动发送任何内容。
2. 把 AI 的回答贴回「每日路线」。也可以直接写下面这样的清单，或从空白一天开始。出发日默认下个周六，请在预览前核对。日期按天顺延，默认币种为 CNY。
3. 预览确认后，拖动站号调顺序，点击站点标记必去、换日期，或用备选替换。点「全程一览」查看多日安排。「加一天」会在行程末尾增加一个空白日。

```text
标题：杭州周末慢游
第1天（湖畔散步）：*断桥【早点去】 → 白堤 → 孤山
第2天：留白
备选：九溪烟树【晴天再去】
```

星号表示必去，方括号内的提醒会保存在备注中。站点间也能用 `->` 分隔。缺少坐标时按游览顺序画示意线，不推断路程。当天有两处不同地点具备同一已知坐标系的坐标时，可切换到「相对方位」。它只连相邻且能定位的站点。可在详情里补录真实坐标，或在地名后、备注前写 `@WGS84(纬度,经度)`，也支持 GCJ02 和 BD09。请保留原始坐标系。

## 当前状态

**本地工作台已可用。** 2026-12-12 在 `rescue/studio` 完成 M4 本地验收，随后加入攻略整理和交互路线图。查看 [验收记录](docs/milestone-reviews/m4.md) 和 [执行记录](codex/m4-execution.md)。尚未提供道路底图、导航和跨设备同步。**TripSpec** 仍是用来导入、导出和保存行程的开放文件格式。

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
