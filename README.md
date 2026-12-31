# SlothTrip

[打开 SlothTrip](https://treehey.github.io/slothtrip/) · [成都](https://treehey.github.io/slothtrip/?demo=chengdu) · [东京](https://treehey.github.io/slothtrip/?demo=tokyo) · [西湖](https://treehey.github.io/slothtrip/?demo=1&map=all) · [整理攻略](https://treehey.github.io/slothtrip/?guide=1) · [粘贴 AI 回复](https://treehey.github.io/slothtrip/?guide=reply)

SlothTrip Studio 把收藏的攻略整理成一份可以动手调整的旅行草图。先看每天去哪、哪几站必去，再慢慢补时间和花费。行程保存在本机浏览器。

## 先用地图试一遍

打开[成都两日游](https://treehey.github.io/slothtrip/?demo=chengdu)，点地图上的「人民公园」，再点「上移」。看日程和连线怎样一起改变。点「交给 AI 继续改」可以预览新的顺序。切换到[东京](https://treehey.github.io/slothtrip/?demo=tokyo)试试其他城市。

在[西湖演示](https://treehey.github.io/slothtrip/?demo=1&map=all)里，北岸和南岸按天分色。点「平湖秋月」，选「用备选替换」，换成「浙江省博物馆」。第一天的参考步行距离会从约 2.8 km 变成 2.9 km。点「全程一览」再看两天的分布。

- 点地图编号和日程会选中同一站。可以缩放、平移、回到路线范围，重叠的站号可重复点按。「显示备选」会标出可定位的备选，点旗子即可选择加入当天。「地图选点」能把自己挑的坐标连同名称加入日程或备选。
- 实线沿路网绘制，虚线仅表示顺序或接驳。成都和东京演示预存了两天的步行路线，杭州西湖使用离线步道。切换出行方式可以比较路程和预计耗时。
- 演示使用手工整理的示例，可以随意修改。刷新会重置，想保留请先导出 JSON。演示与个人行程相互隔离。

## 从攻略开始

1. 在首页点「整理我的攻略」。文字攻略可以合并粘贴，补一句天数和偏好，再复制给常用的 AI。只有截图时选「攻略截图」，把复制的要求和图片一起发给能看图的 AI。攻略已经发给 AI 时选「已在 AI 里」，只复制整理要求和偏好。还没有现成攻略时选「从零商量」，先复制商讨提示词和 AI 聊定目的地与每日节奏，再复制路线整理要求。Studio 不读取对话和图片，不嵌入模型，也不调用 AI API。
2. 用「粘贴 AI 回复」把按天整理的内容贴回「每日路线」。也可以填入成都或东京示例，或从空白一天开始。核对城市、日期、站点及地图位置，确认后才替换当前行程。新旅行默认从下个周六开始，默认币种为 CNY。
3. 预览确认后，拖动日程手柄或「游览顺序」中的站号调顺序。点站点标记必去、换日期，或用备选替换。点「全程一览」查看多日安排。「加一天」会在行程末尾增加一个空白日。
4. 想再和 AI 商量时，点日程上方的「AI 调整路线」或左栏「交给 AI 继续改」，可点选快捷调整建议或手写修改意图，检查预览后复制给外部 AI。默认带上标题、分天顺序、必去和备选，站点备注和坐标需单独勾选。地名没匹配上时，可勾选「请 AI 核对」把待定位的名称列给外部 AI。拿到回复后直接在同弹窗切到「2 · 粘贴 AI 回复」（支持直接粘贴带前后说明的代码块回复，或一键剔除无围栏寒暄行）。默认沿用当前出发日并保留同城同名站点的已有位置、时间、预约与全程预算，确认前会展示本次增删对比与重要站点移除提醒，替换前的草稿自动存入「历史版本」。

```text
标题：成都慢游
城市：成都
第1天（老城散步）：*杜甫草堂【上午慢逛】 → 宽窄巷子 → 人民公园
第2天：文殊院 → 春熙路 → 太古里
备选：成都博物馆【下雨时去】
```

星号表示必去，方括号内的提醒会保存在备注中。站点间也能用 `->` 分隔。杭州西湖附近的文字攻略还能在本地提取地名。试着粘贴「第一天逛断桥和平湖秋月，第二天去雷峰塔，备选灵隐寺」。提取按原文顺序和分天标记生成草稿，可能漏掉小店和偏好。核对匹配的同名地点再确认，已有坐标会保留。

### 地名匹配和地图

- 预览时先在本机匹配地名。「本机未命中时联网补全地名」默认开启，按地点向 Photon 查询，可能附带城市名、参考点坐标和搜索范围。参考点可取自城市、当天行程或备选列表中已有的坐标。当天只有一站已定位时会用该站的位置。想只在本机查找，可以在预览前取消勾选。之后点「联网查地名」或「联网补全」仍可主动查询。
- 另起一行写 `城市：东京`，换城市就在新一天之前再写一行。地名在浏览器里按城市和名称匹配，简称、分店和小店可能漏掉或重名。每个地名都会保留。同名点请核对，选中有位置的站点可以「校正位置」。没找到的点可在「待定位」中选中，移动十字标记后确认，或在详情里查地名、补坐标。
- 有 WGS84 坐标时，西湖一带使用离线图，其他地区可加载全球底图。城市已知但一个地点也没匹配上时，地图可以从城市中心开始选点。没有城市提示可在「地图」里搜索城市或地标。虚线只表示顺序，缺失位置的路段会留空。
- 「显示全球底图」默认勾选，预览前可以取消。成都和东京演示会直接加载底图。开启后浏览器向 OpenFreeMap 请求底图版本和可见区域图块，服务方能获知大致区域，不接收攻略、地名或行程文件。关闭后仍可编辑日程、查看游览顺序或相对方位。
- 可在地名后、备注前写 `@WGS84(纬度,经度)`。GCJ02 和 BD09 原样保留，只用于可比站点之间的相对方位，不自动转换。

### 按实际道路看看一天能走多远

在全球地图下选当天的「步行」「骑行」或「驾车」，展开「分段详情」。选「仅连点」可退回原来的顺序图。行程预览只画顺序，确认导入后才可以算路。

- 每次只算选中日期内相邻且已定位的 WGS84 站点。缺少位置时断开，不跨过缺失站点补线。仅部分路段有结果时，里程和耗时只统计这些路段。调整顺序或坐标后，重新选择出行方式即可重算。
- 「写入行程」把可用路段的交通方式、距离、预计分钟数和来源保存到 TripSpec，可一次撤销。已有的手工、锁定、附费用或说明等交通会保留。路网线形留在当前页面，刷新后可重新计算。估算不含游玩、等待、站点到道路的接驳或实时路况。
- 路网数据来自 [OpenStreetMap 贡献者](https://www.openstreetmap.org/copyright)。除预存和缓存命中的路线外，主动选择出行方式会向 [FOSSGIS 的 OSRM 服务](https://routing.openstreetmap.de/about.html) 发送相关站点坐标和出行方式，服务会记录请求。应用不附带站名、日期、订单或备注。公共服务可能限流或不可用，失败时可继续编辑。发现地图错误可[反馈给 OpenStreetMap](https://www.openstreetmap.org/fixthemap)。

### 带着完整行程和外部 AI 再商量

1. 点「交给 AI 继续改」。默认「仅路线」适合调整分天和站点。要让 AI 看到已保存的交通、预算、时间和预约，选择「完整 TripSpec」。完整 JSON 还可能含订单号、同行人、私人备注和坐标，请先核对。
2. 写好修改要求，复制完整行程和要求到自己的 AI 对话。也可以展开「内容太长？改用文件」，下载文件并单独复制要求。请 AI 返回完整的 TripSpec 1.1.0 JSON，保留原有 ID、版本和 `extensions` 中的临时标记。
3. 点「核对 AI 回复」，贴回 JSON 或选择文件。系统在本机按 ID 比较，显示移站、改名、预算、预约、费用、交通和备选等变化。重要变动需要勾选确认。错行程、缺少标记或本机已变更时，请重新复制当前版本。确认后整份替换，可在「历史版本」找回旧版。不会自动合并两个版本。

该往返通过 `extensions` 携带基于当前内容的版本标记。标记用于发现误贴或过期的回复，不能验证作者身份。应用新版时移除该临时标记并更新版本。要备份、跨设备传输或从头导入其他来源的文件，请用「导出 JSON」和「导入已有行程」。

## 当前状态

**GitHub Pages 和本地版均可用。** 实现保存在 `rescue/studio`，发布分支 `gh-pages` 只包含静态文件。查看 [验收记录](docs/milestone-reviews/m4.md) 和 [执行记录](codex/m4-execution.md)。线上版与本地版、不同浏览器及设备的草稿各自独立，请用 JSON 往返。尚未提供通用地址搜索、实时导航和云同步。**TripSpec** 仍是用来导入、导出和保存行程的开放文件格式。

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

### 发布 GitHub Pages

先运行 `pnpm check`、`pnpm build` 和 `pnpm test:e2e`。运行 `pnpm run package:pages` 生成 `dist/SlothTrip-Pages.zip`。静态文件使用相对路径，可放在项目子目录。CI 只做检查和打包。

经明确授权后，`pnpm run publish:pages` 会重新构建，测试只在 `/slothtrip/` 子路径提供文件的站点，然后将校验过的静态文件推到 `treehey/slothtrip` 的 `gh-pages` 分支。它沿用远程分支历史，不强推，不切换工作树。站点[发布源](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)为该分支的根目录。

### 全球底图与地名库

[OpenFreeMap](https://openfreemap.org/) 提供矢量图块，© [OpenMapTiles](https://openmaptiles.org/)，数据 © [OpenStreetMap 贡献者](https://www.openstreetmap.org/copyright)。地名库筛选自 [Wikidata](https://www.wikidata.org/wiki/Wikidata:Licensing)（CC0，经 [Wikidata Gazetteer](https://huggingface.co/datasets/yuiseki/wikidata-gazetteer/tree/ef7674b5b00f2af07e792332b1d2d9f8ffccdff1)）和 [Atlas of China](https://www.atlasofchina.com/data/)（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)），包含 118,833 条记录和 251,453 个不同写法，含中日文别称。授权和处理说明见[地图与数据来源](apps/studio/src/maps/credits.txt)。

构建直接使用仓库中的压缩地名表。重建时，把原始的 `names.parquet`、`places.parquet`、`sites.csv` 和 `places.csv` 放进独立的临时目录，在仓库根运行 `python tooling/build-gazetteer.py <临时目录>`。脚本校验输入摘要。验证环境为 Python 3.13、DuckDB 2.0.1 和 opencc-python-reimplemented 0.1.7。

### 西湖地图数据

数据 © [OpenStreetMap 贡献者](https://www.openstreetmap.org/copyright)，按 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供。使用 [Geofabrik 浙江数据](https://download.geofabrik.de/asia/china/zhejiang.html) 的 2026-12-01 快照，裁剪水系、绿地、街道与步道，简化几何，筛选了 261 个地名，并按路网预计算了 114 对地点之间的参考步行线。地图右下角「ODbL 数据」可下载衍生数据，含地名、几何、参考路段和坐标说明。西湖离线图不请求第三方瓦片。

正常构建使用仓库中的数据。重建时按 `tooling/west-lake.py` 的说明操作，验证环境为 Python 3.13、osmium 4.4.0、Shapely 2.2.0 和 NetworkX 3.6.1。

### 打包本地版

Windows 安装 PowerShell 7 后，在仓库根目录运行 `pnpm package:local`。生成的 `dist/SlothTrip.zip` 只含本地服务、启动脚本、使用说明和编译产物。在装有 Node.js 22 的电脑上解压后双击 `启动 SlothTrip.cmd` 即可。草稿保存在当前浏览器，压缩包不包含个人数据。

## 原型

原型是交互和视觉参考，不是生产代码或数据契约。预览方法与目录说明见 [prototype/README.md](prototype/README.md)；地图优先版本见 [prototype/map-first-v0.2](prototype/map-first-v0.2/README.md)。

## 历史资料

早期需求探索、Schema v1 草案和重复交付包已移入 `docs/archive/`。它们只用于追溯决策，发生冲突时不得覆盖当前规范源。
