# @gray-zone/loot

## 职责
- 战利品表定义（`LOOT_TABLES`）与战利品源原型（`LOOT_ARCHETYPES`：军用箱、木箱、武器箱、挎包、保险箱、医疗箱、红卡房保险箱、尸体包）。
- `rollLootTable`：基于 `ts-seedrandom`（`prngAlea`）的纯函数抽取，返回契约 `LootRoll`（同物品数量合并）。相同 `(tableId, seed, sourceId)` 永远返回相同结果。
- `generateContainerGrid`：把抽取结果转成填满 `@gray-zone/inventory` 网格的物品实例（带合理护甲耐久、武器膛内弹）。
- `generateBotLoadout`：生成 AI 角色装备与随身可搜刮战利品。

## 边界
- 只依赖 `contracts` / `inventory` / `items` / `ts-seedrandom`；禁止 `three` 与二进制资产。
- 不决定世界坐标（容器位置由对局/地图配置传入 `sourceId` 关联）。

## 命令
- 测试：`pnpm turbo run test --filter=@gray-zone/loot`
