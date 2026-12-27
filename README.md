# 灰区突围 · Gray Zone Extraction

一款纯代码（Node.js + pnpm + TypeScript 文本脚本，全程无 Blender / 无 GUI 建模）构建的 **3D 搜打撤（Loot → Shoot → Extract）战术射击游戏**。

包含完整的「藏身处整备 / 仓库格子 / 商人交易 → 第一人称战局搜刮 / 部位伤害与流血 / AI 交火 / 红卡门禁与电闸联动撤离 → 死亡遗失 / 安全箱保留 / MIA 结算 → 存档写回仓库」双局闭环，并通过真实 Chromium + WebGL + Rapier 物理的端到端浏览器验证。

---

## 一、快速开始

环境要求：Node.js ≥ 22、pnpm 12（仓库 `packageManager` 已指定 `pnpm@12.16.1`）。

```bash
# 1. 安装依赖
pnpm install

# 2. 开发模式（自动构建/使用已生成资产，启动 Vite dev server，默认 5173 端口）
pnpm dev

# 3. 生产构建（通过 Turborepo 先构建离线资产，再构建各 TS 包与 Vite 客户端）
pnpm build

# 4. 启动生产预览（默认 http://localhost:4173/）
pnpm preview

# 5. 全量单元与边界测试（Vitest，含缓存关闭验证）
pnpm test --force

# 6. 严格 TypeScript 类型检查（strict + noUncheckedIndexedAccess + verbatimModuleSyntax）
pnpm typecheck
```

> 离线资产构建：`pnpm assets`（等价于 `pnpm --filter @gray-zone/assets run build`）会调用 Sculta 文本建模、Hullyeah 网格修复与凸包分解、gltf-transform 优化，产出 **44 个 GLB**、碰撞凸包 JSON、`assets-manifest.json` 和自动更新的 `ASSETS.md`。

---

## 二、Monorepo 结构与职责

| 路径 | 包名 | 职责 | 边界约束 |
|---|---|---|---|
| `packages/contracts` | `@gray-zone/contracts` | 跨包共享类型契约与全局架构边界测试 | 零运行时依赖；禁止 import `three`/DOM |
| `packages/items` | `@gray-zone/items` | 物品目录：武器/弹药/防弹衣/头盔/背包/药品/钥匙/贵重品定义与商人价格 | 纯数据 + 纯函数 |
| `packages/inventory` | `@gray-zone/inventory` | 网格背包（宽/高/旋转/堆叠/负重）、自动放置与跨容器转移 | 纯函数、不依赖渲染 |
| `packages/combat` | `@gray-zone/combat` | 七部位 HP、弹道穿透/护甲减伤、后坐散布、流血与药品治疗状态机 | 纯函数、种子可复现 |
| `packages/loot` | `@gray-zone/loot` | 容器原型（武器箱/保险箱/旅行包/遗体等）、种子掉落表与容器网格生成 | 纯函数、确定性随机 |
| `packages/raid` | `@gray-zone/raid` | 对局状态机（`createRaidState` / `stepRaid`）、命令处理、AI 感知/走位/交火/自疗、门禁与电闸、撤离点倒计时、结算与存档回写 | 通过 `RaidWorldPort` 注入物理射线与碰撞移动，自身不 import `three` 或 Rapier |
| `tools/assets` | `@gray-zone/assets` | Sculta `.sculta` → GLB、Hullyeah 凸包分解、gltf-transform 优化、CC0 贴图抓取与 `ASSETS.md` 生成 | **GPL 工具链只准在此离线运行** |
| `tools/e2e` | — | Playwright + Chromium 真浏览器双局 E2E 验证脚本 | 仅验证，不进运行时 |
| `apps/game` | `@gray-zone/game` | Three.js 场景/角色/第一人称视模渲染、Rapier 物理实现（KCC + 凸包 + 部位传感器射线）、Web Audio 程序化音效、HUD/搜刮/背包/地图/藏身处/结算 UI | 可 import `three`、Rapier 与 `packages/*`，不得运行时依赖 GPL 建模工具 |

### 全局契约（`packages/contracts`）

`ItemId`、`ModelKey`（string-only 联合/品牌类型约束）、`RaidId`、`Seed`、`WeaponStats`、`Shot`、`DamageEvent`、`LootRoll`、`ExtractionResult`、`SaveSnapshot`。

### 存档语义

- 浏览器 `localStorage` 键：`gray-zone.save.v1`（`profileToSnapshot` / `snapshotToProfile` 序列化）。
- **撤离成功**：`ExtractionResult.carriedOut` 为全部带出物品，`lost = []`。
- **阵亡 KIA / 超时 MIA**：`carriedOut` 只含安全箱物品，`lost` 为战局遗失物品；回写后立即执行 `ensureNotSoftlocked`（破产时发放保底救济套装，避免死档）。

---

## 三、坐标系与资产/许可硬约束

### 坐标转换只做一次

1. `.sculta` 文本源：**Z-up、米制、右手系**（武器 `+Y` 为枪口方向）。
2. Sculta 导出 GLB 时已经执行一次 Z-up → Y-up：`(x, y, z)_src → (x, z, -y)_glb`。
3. Three.js 场景、第一人称视模与 Rapier 刚体均直接使用 Y-up 加载 GLB —— **绝不再叠加 `-90°` X 旋转**。

### CC0 素材 vs GPL 构建工具链分离

- **外部素材只使用 CC0-1.0**：地面/墙面/金属/木材/沥青共 5 套 Poly Haven PBR 贴图，来源 URL、作者与 SHA 记录于 [`ASSETS.md`](./ASSETS.md)，许可全文与快照存于 `docs/licenses/`。
- **Sculta（GPL-3.0）与 Hullyeah**：仅在 `tools/assets` 构建脚本中调用，**WASM/库不打包进客户端，也不被 `packages/*` 或 `apps/game` 依赖**。客户端只消费 GLB 网格与纯数值 JSON 凸包点云（`colliders.json`）。
- 架构边界（`packages → 不 import three`、不反向依赖 `apps`、不依赖 GPL 工具）由 `packages/contracts/src/boundaries.test.ts` 自动检查。

---

## 四、操作说明

### 藏身处

- 左栏出战装备：点击已装备栏位卸下；下方显示当前选中物品的 **3D 检视台**（自动旋转展示）。
- 中栏：仓库 / 背包 / 口袋 / 安全箱格子。点击物品后可在详情区执行「装备 / 放入背包 / 放入口袋 / 放入安全箱 / 出售」；支持红卡等钥匙放入安全箱（2×2，阵亡/超时仍保留）。
- 右栏：军火与补给商人，点击「购买」直接扣卢布入仓库（不同弹药有不同穿甲/肉伤参数）。
- 顶部：**一键战备配装**（从仓库自动配齐主副武器、甲、头盔、背包与药品弹药）、**一键卸下**、**出售仓库贵重品**、**重置存档**（两步确认）、**出生点选择** 与 **进入战局**。

### 战局内

| 按键 | 功能 |
|---|---|
| 鼠标移动 / 方向键 `← → ↑ ↓` | 视角（点击画面锁定指针；未锁定时方向键兜底） |
| `W A S D` | 移动 |
| `Shift` / `C`（或左 Ctrl）/ `Space` | 冲刺（耗体力）/ 切换蹲伏 / 跳跃 |
| 鼠标左键 / 右键 | 射击（全自动/半自动按武器）/ 机瞄或瞄具开镜（ADS） |
| `R` / `1` / `2` | 换弹 / 切主武器 / 切副武器 |
| `F` | 搜刮容器或遗体、刷卡开红门、拉电闸、关闭当前搜刮窗 |
| `Tab` / `M` / `Esc` | 局内背包（装备/换弹/使用药品）/ 全屏战术地图 / 关闭弹窗 |
| `4` / `5` / `6` / `7` | 快捷药品：绷带 / IFAK 急救包 / 手术包 / 止痛药 |

### 对局目标与撤离

- 地图「海关工业园」包含海关大楼（红卡档案室）、仓库 A/B、集装箱堆场、加油站、配电房、北码头与地下掩体。
- **公路关卡 / 北码头**为常驻撤离点；**地下掩体撤离点**默认关闭，需在配电房附近找到电闸并拉下（或按 `F` 激活电闸）后开放。
- 进入开放撤离圈会触发倒计时与屏幕提示；倒计时结束存活即撤离成功。对局时限 25 分钟，超时未撤离按 MIA 结算。

---

## 五、验证证据（本机实跑）

### 1. 单元与架构边界测试

```bash
$ pnpm turbo run test --force
 Tasks:    14 successful, 14 total
 Cached:    0 cached, 14 total
```

- 共 **8 个测试包、51 项 Vitest 用例**（`pnpm test` 在 turbo 中展开为 15 个任务含资产前置构建）：契约与边界（8 项，含禁止 `three`/二进制/GPL 依赖检查）、物品（3 项）、库存网格（6 项）、战斗与部位伤害/流血/穿透（7 项）、掉落表确定性（4 项）、对局 AI/门禁/撤离/死亡与安全箱语义（7 项）、资产管线产物与凸包/坐标/许可检查（4 项）、客户端引擎测试（12 项，其中 Rapier KCC 与部位射线 10 项、装备装卸 2 项）。

### 2. 类型检查与生产构建

```bash
$ pnpm typecheck
 Tasks: 14 successful (tsc --noEmit strict + noUncheckedIndexedAccess + verbatimModuleSyntax)
$ pnpm build --force
 Tasks: 8 successful, 8 total（含 44 个 GLB + Hullyeah 凸包 + 5 套 CC0 贴图重建，耗时约 18–22s）
```

`turbo.json` 已显式声明 `@gray-zone/game#build` 依赖 `@gray-zone/assets#build` 并配置各自 `outputs` 缓存目录，避免资产重写与 `vite build` 拷贝 `dist` 并发竞争。

### 3. 真浏览器双局 E2E（`tools/e2e/verify_browser.py`）

在无 GPU 容器内以 `xvfb-run` + 有头 Chromium（ANGLE SwiftShader）执行，最近一次全绿实测结果：

- 商人购买弹药扣款 `₽350,000 → ₽330,200`；仓库 AK74 成功装备副武器槽；红卡放入安全箱。
- 战局内固定步模拟平均耗时 **约 1.1 ms / tick**（预算 16.6 ms）。
- 容器搜刮：单件点击 + 全部拿取后容器物品减少、携带物品数增加（自动扩容后背包正常接收）。
- 红卡门解锁成功；激光射线对准 AI 后击杀成功（`kills: 1`），生成遗体容器并打开搜刮。
- 电闸联动验证：拉闸前地下掩体撤离点 `active === false`，拉闸后 `active === true`；站入撤离圈完成倒计时，`status === "extracted"`，`carriedOut` 正常带入、`lost` 为空。
- 第二局超时 MIA：`success === false`，`carriedOut` 仅保留安全箱内 `key_customs`，背包里的伏特加进入 `lost`；回藏身处后原主武器槽清空为 `null`，点击「一键战备配装」后自动配回莫辛纳甘。
- **Console errors = 0，Page errors = 0，Request failures = 0**。

复现命令（需先 `pnpm preview`）：

```bash
xvfb-run -a -s "-screen 0 1600x1000x24" python3 tools/e2e/verify_browser.py
```

### 4. 实机截图（由上述 E2E 直接输出）

| 截图 | 内容 |
|---|---|
| [`01-hideout.png`](./docs/screenshots/01-hideout.png) | 藏身处仓库/装备/商人 + MP5 3D 检视台 |
| [`02-raid-spawn.png`](./docs/screenshots/02-raid-spawn.png) | 战局内海关大楼外腰射视角（CC0 PBR 场景与视模） |
| [`03-ads-view.png`](./docs/screenshots/03-ads-view.png) | MP5 开镜机瞄（照门环居中、受击方向反馈与出血状态） |
| [`03b-ai-closeup.png`](./docs/screenshots/03b-ai-closeup.png) | AI 士兵近景与头顶血条、击杀信息流 |
| [`03c-fullmap.png`](./docs/screenshots/03c-fullmap.png) | `M` 全屏战术地图（地标、门禁、电闸、撤离点） |
| [`04-loot-modal.png`](./docs/screenshots/04-loot-modal.png) | 容器搜刮弹窗（左容器物品，右背包/口袋/安全箱） |
| [`05-red-room.png`](./docs/screenshots/05-red-room.png) | 红卡房内景（重型保险箱组合锁门与把手） |
| [`07-corpse-loot.png`](./docs/screenshots/07-corpse-loot.png) | 搜刮击杀 AI 的遗体 |
| [`09-extract-summary.png`](./docs/screenshots/09-extract-summary.png) | 撤离成功结算（同类物品合并展示、统计写回） |

---

## 六、渲染与物理实现要点（二次开发参考）

- **双 Pass 渲染**：主相机渲染世界后 `clearDepth()`，再用独立 FOV（62°）的第一人称视模场景渲染枪械与手臂，避免枪口插墙。每把武器的开镜位置由各自 `.sculta`/GLB 准星特征坐标（`sightY/sightZ`）加微仰角 `pitch` 精确解算到光轴，并控制枪托尾端离眼净空，避免枪托顶面挡住照门。
- **Rapier 物理**：静态墙体/道具凸包 + 动态门刚体；角色为胶囊 KCC（`computeColliderMovement` 滑动 + 重力 + 落地吸附），命中判定用七部位 kinematic 传感器碰撞体配 `castRayAndGetNormal`（**不能**传 `EXCLUDE_SENSORS`）；墙体视线检测（LOS）只过滤 `G_STATIC` 碰撞组。
- **性能关键点**：固定 60Hz tick 内只调用一次 `world.step()`，不在每个 bot 移动后调用 O(N) 的 `propagateModifiedBodyPositionsToColliders()`，而是按需直接 `setNextKinematicTranslation`；避免全量物理重传播导致的毫秒级掉帧。
- **音频**：`src/engine/audio.ts` 用 Web Audio 振荡器/噪声缓冲/滤波器合成枪声（随距离衰减、延迟与低通）、脚步、换弹、命中、受伤、搜刮、购买、开门、拉闸、治疗、撤离与阵亡音效，零外部音频文件。
