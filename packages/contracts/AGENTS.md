# @gray-zone/contracts

## 职责
- 定义全仓库共用名词与最小签名集（`ItemId` / `ModelKey` / `RaidId` / `Seed` / `WeaponStats` / `Shot` / `DamageEvent` / `LootRoll` / `ExtractionResult` / `SaveSnapshot`）。
- 提供零依赖纯函数工具：向量运算、射线求交、确定性 PRNG（mulberry32 + FNV-1a）、坐标转换约定函数（`zUpToYUp` / `yUpToZUp`）。

## 边界（硬约束）
- **零依赖**：`package.json` 中不得新增运行时 dependencies。
- **禁止** `import three`、禁止引用任何 `.glb` / `.png` / `.wasm` 等二进制资产。
- 不得依赖 `apps/*` 或其他 `packages/*`（保持契约层最底层）。
- 逻辑世界坐标一律 Y-up（three 系），武器正前方 `-Z`；建模 Z-up 转换只在资产导出时发生一次。

## 命令
- 测试：`pnpm --filter @gray-zone/contracts test`（或 `pnpm turbo run test --filter=@gray-zone/contracts`）
- 类型检查：`pnpm --filter @gray-zone/contracts typecheck`
