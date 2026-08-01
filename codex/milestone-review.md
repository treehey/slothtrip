# Codex Milestone Review Prompt

审查当前里程碑是否真正达到退出标准，不要继续编码下一里程碑。

先阅读：

- `planning/slothtrip-p0-devplan-v0.1.md`
- 当前里程碑提示词；
- 实际变更；
- 测试输出；
- CI 状态。

输出：

1. 已达到的退出标准；
2. 未达到的退出标准；
3. 与 PRD/架构不一致的实现；
4. 测试缺口；
5. 无关范围扩张；
6. 技术债；
7. 建议修复顺序；
8. 结论：PASS / PASS WITH CONDITIONS / FAIL。

不要因为代码能够构建就判定 PASS。
