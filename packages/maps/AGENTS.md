# @gray-zone/maps · AGENTS

- 职责：临渊封锁带世界观与势力常量（`WORLD_LORE`）、六张地图元数据目录（`MAP_LIST` / `MAP_CATALOG`）、旧港区分区与 2D 示意矩形（`OLD_PORT_ZONES`）、各地图可复用美术主题令牌（`MapArtTheme`）、灰潮（Ashtide）周期脉冲纯函数（`getAshtideStatus`）。
- 纯数据/纯函数包：**禁止** import `three`、DOM、二进制资产、Rapier、`sculta-3d`/`hullyeah-3d` 或 `apps/*`（受 `packages/contracts` 边界测试强制）。
- 方向：依赖 `@gray-zone/loot`（校验特色容器 ID）；`loot` / `raid` 不反向依赖本包。
- 坐标约定：所有平面示意坐标 `x` 向东为正、`z` 向南为正（three.js 世界 Y-up 的地面投影），单位米。
- 验证：`pnpm turbo run test --filter=@gray-zone/maps`。
