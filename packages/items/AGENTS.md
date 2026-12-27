# @gray-zone/items

## 职责
- 纯数据与纯函数的物品目录（`ItemDef`）：武器（内嵌 `WeaponStats`）、口径弹药、防弹衣/头盔、背包容量、医疗品、高价值战利品、钥匙卡。
- 商人上架清单 `TRADER_STOCK`、按口径查询弹药 `ammoForCalibre`。

## 边界
- 只依赖 `@gray-zone/contracts`；**禁止** `three` 与二进制资产（`modelKey` 仅字符串）。
- 不处理网格摆放逻辑（归 `@gray-zone/inventory`），不处理穿透/伤害公式（归 `@gray-zone/combat`）。

## 命令
- 测试：`pnpm turbo run test --filter=@gray-zone/items`
