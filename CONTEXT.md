# SlothTrip Domain Language

SlothTrip 围绕一份可移植旅行计划连接人工可视化编排和可选 Agent 辅助。本词表固定产品文档、领域模型和界面共同使用的核心术语。

## Product Surfaces

**SlothTrip Studio**:
核心可视化行程编排工作区；用户在其中理解、调整、确认和保存旅行计划。
_Avoid_: AI 审核器、行程展示器、地图收藏夹

**SlothTrip Skill**:
发布后可选的 Agent Companion；通过 TripSpec 生成、整理或修改旅行数据，不取代 Studio 的人工最终决策。
_Avoid_: Studio AI、内置 AI、自动规划后端

**TripSpec**:
Studio、Skill 和其他工具交换完整旅行数据的开放契约。
_Avoid_: Studio 状态、Skill 输出格式、UI Schema

**Workspace**:
Studio 中唯一权威、可编辑的当前旅行计划。
_Avoid_: Preview、地图状态、第二份行程

## Exchange And Import

**Two-stage AI Guidance**:
P0 中可选的本地引导：先复制提示词与外部 AI 商讨可读方案，用户确认后再在同一对话中复制 TripSpec 生成指令，最后回到 Studio 导入。Studio 不调用模型或读取外部对话。
_Avoid_: 内置 AI、自动生成流程、已验证的外部任务状态

**Full-file Round-trip**:
P0 将完整 TripSpec 导出后重新进入隔离 Preview 的往返；确认前不覆盖 Workspace，但不比较新旧版本或自动保护合并。
_Avoid_: 安全重导入、安全合并

**Safe Re-import**:
P1 按 stable ID 比较当前 Workspace 与传入 TripSpec，生成旅行语义修改摘要，并对受保护内容的删除或修改要求明确确认。
_Avoid_: Git Diff、普通导入、自动合并

**Import Preview**:
导入内容在成为 Workspace 前的隔离候选，包含分类、Issue、Repair 和所需确认。
_Avoid_: 草稿、Workspace 副本

**Repair Action**:
对输入执行的一项可追踪、无歧义语法或兼容性修复；它不改变旅行意图，并在导入确认前可见。
_Avoid_: AI 修复、静默纠错、猜测

## Trust And Protection

**Reliability Label**:
从已有领域事实保守派生的只读用户表达：已确认、参考、估算或待确认。
_Avoid_: 可编辑状态、置信度真值、保护状态

**Protection Status**:
表达项目应如何被保留的业务状态，包括 normal、prefer_keep、confirmed、booked 和 paid。
_Avoid_: Reliability Label、权限、硬锁

**Today / Next**:
从同一 Workspace 派生当前日期和当前/下一正式日程的轻量执行视图。
_Avoid_: 执行态行程、第二套 itinerary、实时跟踪
