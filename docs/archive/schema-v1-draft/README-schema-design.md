# TripSpec Schema v1 草案设计说明

## 1. 目标

TripSpec Schema v1 用于表达由外部 AI 生成、由 TripSpec Studio 可视化和编辑的旅行计划。

设计目标：

- 外部 AI 容易生成；
- 用户无需手写；
- 支持不完整和逐步细化的计划；
- 对象 ID 在多轮 AI 修改中保持稳定；
- 支持地图、日程、路线、预算、预约和攻略来源；
- 支持本地文件传递、版本比较和安全合并；
- 不依赖账号、后端或特定地图服务。

默认交换格式为 JSON，YAML 作为等价输入格式。Studio 内部统一转换为标准 JSON 数据模型。

## 2. 核心设计决策

### 2.1 根文档必须带版本号

`schema_version` 固定为 `1.0.0`。版本使用语义化规则：Patch 为兼容修正，Minor 新增可选字段，Major 表示破坏性变化。

### 2.2 所有可独立修改对象必须有稳定 ID

Trip、Day、Place、ItineraryItem、CandidateItem、Expense、Source 和 AlternativeGroup 都必须有 ID。外部 AI 修改已有行程时必须保留未变化对象的 ID。

### 2.3 地点与行程项目分离

`places` 保存地点实体，`days[].items[]` 通过 `place_id` 引用。这样同一酒店可跨多天复用，地点确认后所有引用同步更新。

### 2.4 时间使用多精度模型

支持 `unscheduled`、`period`、`approximate`、`exact` 和 `range`，不强迫用户在早期精确到分钟。

### 2.5 AI 建议与地图校验分离

交通段保留 `source` 和 `status`。AI 初始输出应使用 `source: ai` 与 `status: needs_update`；地图校验后更新为 `source: map` 和 `status: verified`。

### 2.6 预算区分计价单位和确定程度

金额必须包含 `currency`、`per` 和 `certainty`。例如每人预计 ¥108 与整单已付款 ¥960 是不同语义。

### 2.7 人工成果需要保护状态

项目支持 `normal`、`prefer_keep`、`confirmed`、`booked`、`paid`。AI 新版本删除或修改 booked/paid 项目时必须重点提示。

### 2.8 来源是一等数据

地点、正式项目和候选项均可保存攻略来源。MVP 不抓取内容，只保存链接、标题、摘要与备注。

### 2.9 候选项目与正式日程分离

`candidate_items` 保存未安排、备用、二选一和已排除但仍需保留的项目。

### 2.10 扩展字段命名空间化

主要对象支持 `extensions`，建议使用反向域名或包名作为 key，避免核心 Schema 无限膨胀。

## 3. 根结构

```text
TripSpecDocument
├── schema_version
├── document_id
├── revision
├── generator
├── trip
├── travelers
├── places
├── days
├── candidate_items
├── alternative_groups
├── trip_expenses
└── extensions
```

## 4. MVP 必填字段

根对象必填：`schema_version`、`trip`、`places`、`days`。

Trip 必填：`id`、`title`、`start_date`、`end_date`、`default_currency`。

Day 必填：`id`、`date`、`items`。

ItineraryItem 必填：`id`、`type`、`title`、`time`。

Place 必填：`id`、`name`。

经纬度、精确时间、地址、预算、交通、预约和来源都允许缺失，由 Studio 标记为待完善。

## 5. JSON Schema 与业务校验边界

JSON Schema 负责类型、枚举、必填、日期时间格式和数字范围。

Studio 业务校验负责：

- 旅行日期先后；
- Day 是否在日期范围内；
- ID 是否全局唯一；
- place_id 和 day_id 引用是否存在；
- 时间重叠；
- 预算汇总；
- 路线折返；
- 新版本是否丢失受保护字段。

## 6. AI 修改规则

1. 保留未变化对象 ID；
2. 不为已有对象重新生成 ID；
3. 不删除与用户要求无关的内容；
4. 默认保留来源、人工备注、预约、付款和保护状态；
5. 无法确定时保留原值或标记待确认；
6. 返回完整 TripSpec 文档；
7. JSON 外不要添加说明。

## 7. v1 暂不表达

账号、权限、云同步、实时协作、完整 AA、二进制附件、实时位置、天气自动重排、复杂路线优化和完整订单模型。

## 8. 编码前需要验证的问题

1. 独立 `places` 是否让 AI 输出过于复杂；
2. JSON/YAML 是否首发都作为正式格式；
3. 候选项进入日程后如何保存来源候选 ID；
4. 住宿是否需要独立对象；
5. 交通段是否继续挂在后一个项目上；
6. Expense 是否增加数量和分摊人数；
7. 跨午夜时间如何表示；
8. 版本元数据是否写入交换文件；
9. extensions 命名规范；
10. 国内地图 provider_refs 字段。
