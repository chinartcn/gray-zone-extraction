# @gray-zone/inventory

## 职责
- 纯函数、不可变更新的二维网格背包（`GridContainer` / `GridItem`）：尺寸/旋转、重叠与越界检测、并堆与自动摆放（`autoAdd`）、原子物品转移（`transferItem` / `transferAll`）、跨网格堆叠消耗（`consumeItems`）。
- 装备栏 `Loadout`（主武器、副武器、防弹衣、头盔、背包 + 口袋 `pockets` + 安全箱 `secure` + 背包格 `bag`），背包容量由所穿背包 `ItemDef.backpack` 决定。
- 负重与价值、物品 ID 展开（供结算 `ExtractionResult` 使用）。

## 语义约定
- **绝不吞物品**：任何转移/装备操作若目标放不下，整体回滚返回 `ok: false`。
- `autoAdd` 先并堆后找格，返回实际放入数量 `added`，放不下的数量留给调用方（如留在战利品箱里）。
- `secure`（2x2 安全箱）中的物品在阵亡/超时时依然带回（见 `ExtractionResult` 注释）。

## 边界
- 仅依赖 `@gray-zone/contracts`、`@gray-zone/items`；禁止 `three` 和二进制资产。

## 命令
- 测试：`pnpm turbo run test --filter=@gray-zone/inventory`
