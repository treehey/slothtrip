# P0 持续执行记录

> 目标：在不越过架构与安全边界的前提下，尽可能完成 SlothTrip P0；每个里程碑都经过实现、验证、审查和独立 Git commit。
>
> 当前本地实现分支为 `rescue/studio`，原规划分支为 `codex/m4-planning`
>
> 最后更新于 2026-12-12

## 权威来源

1. `docs/slothtrip-prd-v0.3.2-human-agent-visual-planning.md`
2. `schema/tripspec.schema.v1.1.0.json`
3. `docs/slothtrip-system-architecture-v0.1.md`
4. `CONTEXT.md`
5. `planning/slothtrip-p0-devplan-v0.4.md`
6. 当前里程碑对应的 `codex/0x-*.md`

## 阶段状态

| 阶段                       | 状态           | 验证与提交                                   |
| -------------------------- | -------------- | -------------------------------------------- |
| M0 仓库与契约              | 已完成         | `53f564b`、`c28d53a`                         |
| M1 导入流水线              | 已完成         | `ba9e57d`                                    |
| M2 工作区领域核心          | 已完成         | `8fc7d08`；96 项测试与双轴独立复核通过       |
| M3 本地持久化              | 已完成（PASS） | `2d98d9b`；最终门禁通过                      |
| M4 Studio Shell / 编排基础 | 本地通过       | [M4 审查记录](../docs/milestone-reviews/m4.md) |
| M5 地图—日程联动           | 未开始         | 依赖 M4 PASS；按开发计划 v0.4                |
| M6 实时 Provider Spike     | 暂不进入首轮   | 外部 Key、服务条款与域名授权就绪后单独决策   |
| M7 P0 加固与发布           | 未开始         | 依赖 M5 PASS；远程发布动作集中到最后         |
| M8 SlothTrip Skill Preview | 发布后路线     | 不阻塞 P0；依赖 M7 发布判断                  |

## 已完成：M2 最终闭环

- [x] `Money` DTO 与权威 JSON Schema 完全一致。
- [x] Schema 包导出稳定 ID、枚举和 date-time 运行时 guards，Core 不再复制规则。
- [x] Candidate ↔ Item 类型显式双向映射。
- [x] 新 Item/Candidate ID 在产生 patches 前执行全局稳定 ID 冲突检查。
- [x] `calculatedAt` 与 Ajv `date-time` 使用同一校验语义。
- [x] 新增正反例回归测试，运行 `pnpm check`、`pnpm build`、`git diff --check`。
- [x] 更新 M2 里程碑审查和机器任务板，完成双轴独立复核。

## M4 本地工作台与恢复记录

- [x] M2 本地退出标准与阶段提交完成。
- [x] PRD v0.3 与 P0 开发计划 v0.2 落仓并更新当前文档入口。
- [x] M4–M7 提示词和机器任务板与新产品方向对齐。
- [x] 按 `codex/03-storage-m3.md` 实施本地持久化，并完成最终独立复验（`2d98d9b`）。
- [x] 完成 `planning/m4-studio-shell-execution-plan.md`，冻结 Studio Runtime、共享 UI 状态、Core 命令补齐和 M4-A—M4-F 的验证/提交边界。
- [x] 吸收 v0.3.2 竞品修订并完成 r1 整理：区分 P0 整文件往返与 P1 安全重导入，冻结可靠性派生规则、透明 repair 和 M5 Today / Next 范围。
- [x] 复核 ViaMate 当前站点并把“两阶段 AI 商讨/生成”从研究结论落实为 M4 首页路径、共享提示词资产和可验证的导入衔接；不引入内置 AI。
- [x] 保留 `dfa20d5` 规划分支，将 `6771624` 到 `e1a3970` 的 7 个提交接入本地实现分支。
- [x] M4-B 至 M4-F 的本地操作和验收见 [执行记录](../codex/m4-execution.md)。验收提交 `3d22440`。未推送或部署。

## 执行约定

- 每次只实现依赖链上的当前里程碑，不提前引入 P1 或业务后端。
- 每个阶段先运行相关测试，再运行全仓库门禁；失败不得记录为 PASS。
- 每个独立阶段只提交其范围内的代码、测试和文档。
- 本地可完成的技术决策自行记录；账号、密钥、服务条款、远程发布等外部事项集中到最终汇报。

## 决策记录

### D-001：M6 不阻塞首个 P0

实时中国地图 Provider 需要 Key、域名白名单、服务条款和隐私审查。按照开发计划，首个 P0 以 Static Provider 与手动地点确认发布；M6 保持隔离，只有门禁齐备后才进入合并评审。

### D-002：工作区变更从 M1 基线迁入专用分支

M2 变更原本位于 `main` 的未提交工作区。为保持主分支可恢复并满足分阶段提交要求，后续工作在 `codex/complete-p0` 上完成。

### D-003：Candidate 与 Item 类型采用有损但可导出的显式映射

两个 Schema 枚举并不对称：Candidate 只有通用 `transport`，Item 区分 `intercity_transport` / `local_transport`，而 `free_time` / `note` 没有 Candidate 对应项。P0 采用以下确定性规则：Candidate `transport` 排期为 `local_transport`；两种 Item transport 退回为 Candidate `transport`；`free_time` / `note` 退回为 `other`。原始 Candidate 与 `origin_candidate_id` 关系仍保留，因此从 Candidate 排期后再退回不会丢失其原类型。

### D-004：显式交通端点是可保留的文件事实

Schema 允许 `transport_from_previous` 显式声明与相邻项目地点不同的 `from_place_id` / `to_place_id`。导入与无修改导出必须保留这些合法端点；领域不变量只校验交通段目标和地点引用。排序、跨日移动、候选加入或退回等结构编辑发生后，命令层才重建受影响的派生端点并标记路线需要更新。

### D-005：PRD v0.3 纠偏产品表达，不推翻 M0–M3

SlothTrip 的当前主定位是地图与日程双向联动的可视化行程编排工具。PRD v0.3 决定产品定位、优先级和 M4 之后的体验；架构 v0.1 继续决定模块边界和领域语义，开发计划 v0.2 保留 M0–M3 并修订 M4–M7。校验、AI 修改保护和 TripSpec 是增强能力，不作为首页主叙事。

### D-006：Human ↔ Agent 是渐进产品原则，不伪装为 P0 安全合并

PRD v0.3.2 将 TripSpec 固定为 Studio 与可选 Skill 之间唯一正式的数据交换契约。P0 只承诺完整文件导出、隔离 Preview 和人工确认；按 stable ID 比较、旅行语义修改摘要及 locked/booked/paid 保护属于 P1 安全重导入。可靠性标签仅由现有领域事实保守派生，不替代时间精度、route status、booking/payment/protection，也不新增第二套可编辑真值。M8 Skill Preview 是 M7 发布后的独立 Companion Track，不阻塞 P0。

### D-007：两阶段 AI 引导是本地复制流程，不是 Studio 内置 AI

M4 首页把“试用示例、和 AI 一起规划、导入已有行程”作为三条用户路径。“和 AI 一起规划”先复制只商讨可读方案的提示词，用户确认后再在同一个外部 AI 对话中复制 TripSpec 生成指令，最后回到 Studio 导入。Studio 不读取对话、不发送旅行资料、不判断外部 AI 是否完成；已有文件或本地草稿的用户可以跳过该流程。这样吸收 ViaMate 的低门槛引导，但不改变本地优先、无模型依赖和 TripSpec 契约边界。
