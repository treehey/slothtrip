# TripSpec Schema 1.0.0 → 1.1.0 迁移说明

## 版本性质

1.1.0 是架构阶段的兼容性增强版本，增加可选字段，不删除 1.0.0 字段。

## 新增字段

### Geo

- `crs`
- `source`
- `locked`

### Place

- `match_source`
- `match_provider_id`

### TimeSpec

- `end_day_offset`

### Transport

- `locked`
- `provider_id`
- `calculated_at`

### ItineraryItem

- `origin_candidate_id`

### CandidateItem

- `state`
- `scheduled_item_id`

## 迁移默认值

- 缺失 `geo.crs` → `UNKNOWN`
- 缺失 `geo.source` → `unknown`
- 缺失 `geo.locked` → `false`
- 缺失 `place.match_source` → 根据旧 `match_status` 推断；无法判断时为 `unknown`
- 缺失 `time.end_day_offset` → `0`
- 缺失 `transport.locked` → `false`
- 缺失 `candidate.state` → `available`

## 不允许静默推断

以下信息没有明确证据时不得自动生成：

- `origin_candidate_id`
- `scheduled_item_id`
- 人工确认地点
- 具体 CRS
- Provider ID
- `end_day_offset: 1`

迁移后的文件若包含 `UNKNOWN` CRS 或无法确认的候选关系，应产生 warning 或进入 recovered 状态，而不是伪装为完全确认的数据。

## 双向关系校验

当 `CandidateItem.state` 为 `scheduled`：

- 必须有 `scheduled_item_id`
- 对应 ItineraryItem 必须存在
- 对应 `ItineraryItem.origin_candidate_id` 必须等于 CandidateItem.id

当 ItineraryItem 有 `origin_candidate_id`：

- 对应 CandidateItem 必须存在
- CandidateItem.state 必须为 `scheduled`
- CandidateItem.scheduled_item_id 必须等于 ItineraryItem.id
