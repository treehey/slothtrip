# Codex Prompt 08 — SlothTrip Skill Preview

前置条件：M7 已通过并完成 P0 发布判断。M8 是发布后的独立 Companion Track，不属于 P0 门禁。

只执行 **M8：SlothTrip Skill Preview**。Skill 只通过 TripSpec 与 Studio 交换完整旅行数据，不依赖 Studio Runtime，不修改 Schema、Domain、Storage 或 Provider 边界。

## 交付

- `SKILL.md`、精简 reference、真实 examples 与 fixtures；
- plan、import、revise、explain 四类语义工作流；
- 使用当前 TripSpec Schema 版本输出完整文档；
- revise 保持 stable ID，不静默删除 locked/booked/paid、来源、备注和 extensions；
- 不确定信息保留 unknown/estimated/requires-confirmation 语义；
- 输出进入 Studio 的整文件隔离 Import Preview；
- 合法与非法输出的 Schema/Importer 合同测试；
- 许可证、参考项目和品牌独立性审查。

## 强制边界

- Skill 不负责地图、拖拽、Undo/Redo、本地持久化或最终人工确认；
- Skill 不保证路线、营业时间、价格或预约绝对准确；
- P0 Import Preview 不得被描述为 P1 安全重导入、语义 Diff 或保护合并；
- 不新增 MCP、Agent 直接领域命令或 Studio 内置模型；
- 不复制第三方 Schema、品牌文案、垂直规则、代码或视觉资产，除非许可证和归属已明确审查。

## 退出标准

- 至少三个真实示例产生合法 TripSpec；
- revise fixtures 保持 stable ID 与人工保护字段；
- Studio 可将输出作为隔离 Preview 导入；
- Skill 无 Studio 运行时依赖；
- 完整测试、文档审查和许可证检查通过。
