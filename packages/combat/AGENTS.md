# @gray-zone/combat

## 职责
- 身体部位血量模型（7 部位：头/胸/腹/双臂/双腿，各自血量上限；头或胸归零死亡，四肢打黑后受击外溢伤害）。
- 弹道穿甲与钝伤：`computeBulletHit`（弹药穿透力 vs 护甲等级与耐久比例 + 距离衰减，调用方传入 0..1 的 `roll` 保证纯函数可复现）。
- 流血状态与 `tickHealth` 持续流血、药品结算 `applyMed`（绷带止血 / IFAK 回血 / CMS 修复黑肢 / 止痛药止痛计时）。
- 负重/护甲/黑腿对移速的影响、耐力消耗。
- 武器射击间隔、ADS/蹲姿/移动/热量散布合成 `effectiveSpreadRad`、确定性后坐曲线 `recoilKickForShot` 与弹着散布 `applySpreadDirection`。

## 边界
- 仅依赖 `contracts`、`items`；禁止 `three`、物理引擎与二进制资产。
- 不直接读取系统时钟或 `Math.random()`：时间（`nowSec`）与随机数（`roll`）一律由参数传入。

## 命令
- 测试：`pnpm turbo run test --filter=@gray-zone/combat`
