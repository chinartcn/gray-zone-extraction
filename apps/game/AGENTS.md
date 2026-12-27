# @gray-zone/game

搜打撤 3D 射击客户端（Three.js r187 + Rapier 0.21 + Vite）。

## 职责
- 组装纯逻辑包：`@gray-zone/raid`（对局固定步模拟）、`@gray-zone/combat`、`@gray-zone/inventory`、`@gray-zone/items`、`@gray-zone/loot`、`@gray-zone/maps`（地图/主题令牌）、`@gray-zone/contracts`。
- 渲染与物理桥接：
  - 加载 `public/assets/generated` 下的 Sculta GLB（已在导出时完成 Z-up→Y-up 转换，**严禁再次旋转 -90° X**）与 `data/colliders.json`（Hullyeah 凸包点云 → Rapier `convexHull`）。
  - 加载 Poly Haven CC0 PBR 贴图；GLB 模型生成离屏 3D 背包图标。
  - 第一人称视角、视模（独立 pass 渲染防穿墙）、曳光/弹孔/血雾、AI 人物关节动画、藏身处检视台。
- 游戏内交互：HUD、罗盘、小地图/全图、7 部位生命面板、F 搜刮容器/门禁/电闸、Tab 背包、M 地图、结算屏（`ExtractionResult.carriedOut` / `lost`）与藏身处（仓库、商人、一键战备、安全箱规则）。
- 程序化 Web Audio 音效；`localStorage` 存档（`SaveSnapshot` 序列化校验）。
- `window.__GRAY_ZONE__` 自动化验证接口（传送、瞄准、固定步推进、命令注入、搜刮、触屏模式开关）。

## 搜刮 / 主题 / 复用组件 / 移动端
- **长搜与声纹**：`F` 交互发 `startSearch`；`searchStarted` 显示 HUD 进度环与秒数，`searchNoise` 驱动声纹音效，`searchFinished` 自动弹出搜刮窗，`searchCancelled` 提示中断；上锁容器由内核 `notice` 给出钥匙名提示。
- **主题令牌**：`assets/models.ts` 的材质分类正则与线性色、`world/sceneBuilder.ts` 的雾/天空/光照、`main.ts` 的曝光/环境强度与 UI CSS 变量全部读取 `@gray-zone/maps` 的 `MapArtTheme`，禁止在客户端硬编码主题色。
- **可复用场景模块**：`src/world/modules.ts` 提供建筑门窗切分、坡道、集装箱堆场、掩体线、容器放置器等纯拼装函数；新地图布局在 `src/world/mapLayout.ts` 风格下组合这些模块。
- **UI 组件库**：`src/ui/components.ts` 统一 `Button / Panel / Modal / Tabs / ItemGrid / ItemCard / Tooltip / ProgressBar / EmptyState / Toast`，各页面必须复用，不得另起样式体系。
- **移动端**：`src/ui/touchControls.ts` 基于 Pointer Events 实现虚拟摇杆、右侧滑动视角与动作按钮；`styles.css` 负责 ≤900px / ≤430px 响应式与安全区适配；修改 UI 时须同时跑 `tools/e2e/verify_mobile.py`。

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
