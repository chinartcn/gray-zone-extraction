# @gray-zone/game

搜打撤 3D 射击客户端（Three.js r187 + Rapier 0.21 + Vite）。

## 职责
- 组装纯逻辑包：`@gray-zone/raid`（对局固定步模拟）、`@gray-zone/combat`、`@gray-zone/inventory`、`@gray-zone/items`、`@gray-zone/loot`、`@gray-zone/contracts`。
- 渲染与物理桥接：
  - 加载 `public/assets/generated` 下的 Sculta GLB（已在导出时完成 Z-up→Y-up 转换，**严禁再次旋转 -90° X**）与 `data/colliders.json`（Hullyeah 凸包点云 → Rapier `convexHull`）。
  - 加载 Poly Haven CC0 PBR 贴图；GLB 模型生成离屏 3D 背包图标。
  - 第一人称视角、视模（独立 pass 渲染防穿墙）、曳光/弹孔/血雾、AI 人物关节动画、藏身处检视台。
- 游戏内交互：HUD、罗盘、小地图/全图、7 部位生命面板、F 搜刮容器/门禁/电闸、Tab 背包、M 地图、结算屏（`ExtractionResult.carriedOut` / `lost`）与藏身处（仓库、商人、一键战备、安全箱规则）。
- 程序化 Web Audio 音效；`localStorage` 存档（`SaveSnapshot` 序列化校验）。
- `window.__GRAY_ZONE__` 自动化验证接口（传送、瞄准、固定步推进、命令注入、搜刮）。

## 边界
- 本包可以 import `three` 与 `three/addons/*`，但**不得** import `sculta-3d` / `hullyeah-3d`（GPL 工具链只在 `tools/assets` 构建期运行，产物为纯 GLB + JSON）。
- 不修改 `packages/*` 的纯函数语义；对局规则问题回到对应 package 修。
- 物理封装在 `src/engine/physics.ts`（`PhysicsWorld` 实现 `RaidWorldPort`）。固定步顺序：玩家 KCC 规划 → `world.step()` → 回写脚底坐标 → `stepRaid`（内部通过 `port.moveCharacter` 移动 AI）。

## 测试与构建
```bash
pnpm turbo run test --filter=@gray-zone/game
pnpm --filter @gray-zone/game run typecheck
pnpm --filter @gray-zone/game run build
```
开发服务器：`pnpm dev`（根目录脚本，端口 5173）。
