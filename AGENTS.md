# 灰区突围 · Monorepo AGENTS 总纲

- 依赖方向：`apps → packages`；`packages/*` 之间不得循环依赖；`packages/*` 禁止 import `three`、DOM 或二进制资产（由 `packages/contracts` 的边界测试强制）。
- 契约稳定：`packages/contracts` 零运行时依赖，`ItemId`、`ModelKey`（string-only）、`RaidId`、`Seed`、`WeaponStats`、`Shot`、`DamageEvent`、`LootRoll`、`ExtractionResult`、`SaveSnapshot` 为全局共享契约。
- 确定性核心：`packages/raid` 通过 `stepRaid(state, dtSec, commands, port)` 推进，纯 JSON 状态、可种子复现；物理通过 `RaidWorldPort` 注入（浏览器端为 Rapier 实现）。
- 坐标约定：Sculta 源 Z-up 米制 → GLB 导出时转换一次到 Y-up；three.js / Rapier 运行时一律 Y-up，禁止再给 GLB 叠加 `-90°` X 旋转。
- GPL / CC0 分离：Sculta / Hullyeah 仅在 `tools/assets` 构建期使用；客户端只加载 GLB 与 JSON 凸包点云。外部素材仅 CC0 并记录来源与许可快照（见 `ASSETS.md`）。
- TypeScript 严格配置：`strict`、`noUncheckedIndexedAccess`、`verbatimModuleSyntax`（跨包 type-only 导入写 `import type`）。
- 每个包收尾必须跑通：`pnpm turbo run test --filter=<pkg>`；交付前跑 `pnpm test` 与 `pnpm build` 全绿。
