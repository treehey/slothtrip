# Codex 执行提示词：应用 SlothTrip PRD v0.3 文档修订

你现在需要在 `treehey/slothtrip` 仓库中应用一组产品文档修订。

## 一、目标

将 SlothTrip 的当前产品方向明确为：

> 地图与日程双向联动的可视化行程编排工具。

核心结果是：

- 看清；
- 调整；
- 安心执行。

校验、AI 修改保护和 TripSpec 是增强能力，不是产品主定位。

## 二、输入文件

我会向你提供：

1. `slothtrip-prd-v0.3-visual-planning.md`
2. `slothtrip-p0-devplan-v0.2.md`

请先完整阅读仓库中的：

- `README.md`
- `START-HERE.md`
- `docs/README.md`
- `docs/slothtrip-prd-v0.2-architecture-ready.md`
- `docs/slothtrip-system-architecture-v0.1.md`
- `planning/slothtrip-p0-devplan-v0.1.md`

再处理新文件。

## 三、文件落位

将文件放置为：

```text
docs/slothtrip-prd-v0.3-visual-planning.md
planning/slothtrip-p0-devplan-v0.2.md
```

不要删除旧文档。旧版本保留用于追溯。

## 四、需要同步修改的入口文档

更新：

```text
README.md
START-HERE.md
docs/README.md
```

要求：

### `README.md`

- 产品首句改为“地图与日程双向联动的可视化行程编排 Web 应用”；
- 不再把外部 AI 作为唯一输入前提；
- 明确 TripSpec 是开放文件契约；
- 当前里程碑状态必须根据仓库实际情况填写，不得猜测；
- 原型仍标记为参考，不是生产代码。

### `START-HERE.md`

- 当前 PRD 指向 v0.3；
- 当前开发计划指向 v0.2；
- 系统架构和 Schema 版本保持原链接；
- 当前里程碑入口根据仓库实际状态决定；
- 不自行推进下一里程碑。

### `docs/README.md`

开工阅读顺序更新为：

1. PRD v0.3；
2. 系统架构 v0.1；
3. P0 开发计划 v0.2；
4. Schema 1.1.0；
5. 技术选型；
6. Schema 迁移说明。

权威边界补充：

- PRD v0.3 决定产品定位、优先级和 M4 之后体验；
- 架构 v0.1 仍决定模块边界和领域依赖；
- 开发计划 v0.2 只修订 M4–M7；
- PRD v0.2 与开发计划 v0.1 保留用于追溯。

## 五、一致性审查

搜索仓库中下列表述：

- “把任意 AI 生成的行程”
- “AI 行程审核”
- “PRD v0.2”
- “P0 开发计划 v0.1”
- “M4 编排模式”
- “M5 静态地图”

判断哪些是：

1. 当前规范入口，需要更新；
2. 历史、归档或里程碑记录，应保留；
3. 代码注释或测试，与产品方向无关，不应改动。

不要在 `docs/archive/` 中批量替换。

## 六、范围限制

本任务只修改文档，不修改：

- Schema；
- TypeScript；
- Importer；
- Domain；
- Storage；
- Studio 代码；
- 原型代码；
- package.json；
- CI。

不要实现 M3、M4、M5 或地图 Provider。

## 七、验证

完成后执行：

```bash
git diff --check
```

如仓库有 Markdown lint 或文档检查命令，也执行对应命令。

然后检查：

- 所有新链接存在；
- `docs/README.md` 的阅读顺序正确；
- `README.md`、`START-HERE.md` 和 `docs/README.md` 不再把 v0.2 当作当前产品规范；
- 没有误改归档文档；
- 没有修改代码文件；
- 文档没有宣称尚未完成的里程碑已经完成。

## 八、提交方式

先规划，再执行。

建议创建独立分支：

```text
docs/product-direction-v0.3
```

建议分两个提交：

```text
docs: add visual planning PRD and revised P0 plan
docs: update current documentation entrypoints
```

不要直接推送或合并，除非我明确要求。

## 九、最终报告

报告：

1. 新增文件；
2. 修改文件；
3. 未修改范围；
4. 一致性检查结果；
5. 验证命令结果；
6. 当前工作区和分支状态；
7. 需要我确认的内容。

如发现新文档与现有架构存在真实冲突，不要自行扩大修改范围；列出冲突、影响和推荐方案后停止。
