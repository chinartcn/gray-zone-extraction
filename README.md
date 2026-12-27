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

> 离线资产构建：`pnpm assets`（等价于 `pnpm --filter @gray-zone/assets run build`）会调用 Sculta 文本建模、Hullyeah 网格修复与凸包分解、gltf-transform 优化，产出 **90 个 GLB**、碰撞凸包 JSON、`assets-manifest.json` 和自动更新的 `ASSETS.md`。

---

## 二、Monorepo 结构与职责

| 路径 | 包名 | 职责 | 边界约束 |
|---|---|---|---|
| `packages/contracts` | `@gray-zone/contracts` | 跨包共享类型契约与全局架构边界测试 | 零运行时依赖；禁止 import `three`/DOM |
| `packages/items` | `@gray-zone/items` | 物品目录：武器/弹药/防弹衣/头盔/背包/药品/钥匙/贵重品定义与商人价格 | 纯数据 + 纯函数 |
| `packages/inventory` | `@gray-zone/inventory` | 网格背包（宽/高/旋转/堆叠/负重）、自动放置与跨容器转移 | 纯函数、不依赖渲染 |
| `packages/combat` | `@gray-zone/combat` | 七部位 HP、弹道穿透/护甲减伤、后坐散布、流血与药品治疗状态机 | 纯函数、种子可复现 |
| `packages/loot` | `@gray-zone/loot` | 41 条容器原型（34 类新目录 + 7 条旧兼容）、31 张种子掉落表与容器网格生成 | 纯函数、确定性随机 |
| `packages/maps` | `@gray-zone/maps` | 6 张地图元数据、势力设定、灰潮周期脉冲、美术主题令牌（色板/材质分类正则/线性色/光照雾效） | 纯数据、零 three/DOM 依赖 |
| `packages/raid` | `@gray-zone/raid` | 对局状态机（`createRaidState` / `stepRaid`）、长搜计时/声纹/上锁校验、AI 感知/走位/交火/自疗、门禁与电闸、撤离点倒计时、结算与存档回写 | 通过 `RaidWorldPort` 注入物理射线与碰撞移动，自身不 import `three` 或 Rapier |
| `tools/assets` | `@gray-zone/assets` | Sculta `.sculta` → GLB、Hullyeah 凸包分解、gltf-transform 优化、CC0 贴图抓取与 `ASSETS.md` 生成 | **GPL 工具链只准在此离线运行** |
| `tools/e2e` | — | Playwright + Chromium 真浏览器双局 E2E 验证脚本 | 仅验证，不进运行时 |
| `apps/game` | `@gray-zone/game` | Three.js 场景/角色/第一人称视模渲染、Rapier 物理实现（KCC + 凸包 + 部位传感器射线）、Web Audio 程序化音效、UI 组件库、触屏控制层、HUD/搜刮/背包/地图/藏身处/结算 UI；`world/modules.ts` 与 `world/portModules.ts` 提供「基础房间 → 院落/街区模块 → 地图拼装」三层可复用模块 | 可 import `three`、Rapier 与 `packages/*`，不得运行时依赖 GPL 建模工具 |

### 全局契约（`packages/contracts`）

`ItemId`、`ModelKey`（string-only 联合/品牌类型约束）、`RaidId`、`Seed`、`WeaponStats`、`Shot`、`DamageEvent`、`LootRoll`、`ExtractionResult`、`SaveSnapshot`。

### 存档语义

- 浏览器 `localStorage` 键：`gray-zone.save.v1`（`profileToSnapshot` / `snapshotToProfile` 序列化）。
- **撤离成功**：`ExtractionResult.carriedOut` 为全部带出物品，`lost = []`。
- **阵亡 KIA / 超时 MIA**：`carriedOut` 只含安全箱物品，`lost` 为战局遗失物品；回写后立即执行 `ensureNotSoftlocked`（破产时发放保底救济套装，避免死档）。

---

## 三、地图与容器目录

### 3.1 六张地图（`@gray-zone/maps`）

| 顺序 | 地图 | 定位 | 势力 / 特色容器 | 状态 |
|---|---|---|---|---|
| 1 | **旧港区** `old_port` | 入门图，动线直、撤离近 | 旧港驻守散兵 / 海运集装箱、海关锁柜、吊机控制箱 | ✅ 已实装可玩 |
| 2 | 雾港站 `fogport_station` | 地下近战、声纹压力拉满 | 封锁站残兵 / 行李寄存柜、地铁储物柜、信号控制柜、售票机 | 设定已就绪，待开放 |
| 3 | 潮岸核电站 `tidal_npp` | 高风险高回报、能源/科技物资 | 深潮能源驻守人机 / 铅屏蔽箱、核料罐、反应堆检修箱、配电柜 | 设定已就绪，待开放 |
| 4 | 灰岸生物 `ashcoast_bio` | 医疗/生物样本与剧情核心 | 灰岸安保残部 / 低温样本柜（需旧权限密钥）、冷藏箱、服务器机柜 | 设定已就绪，待开放 |
| 5 | 北岸区 `northshore` | 雪山工业大场、重装物资 | 北岸重工重装守卫 / 重型工具柜、机床箱、冻僵登山包、遇难者遗物 | 设定已就绪，待开放 |
| 6 | 对峙港 `standoff_port` | 第三方武装割据的港口油田 | 莫纳连队 / 连队军械箱、弹药铁柜、油样罐、走私暗格 | 设定已就绪，待开放 |

每张地图的 `art` 主题令牌（雾/天空/日照/曝光/材质分类正则与线性色）同时驱动 3D 场景与模型材质，新增地图只需提供元数据与布局模块即可复用整套渲染与玩法。

### 3.2 容器原型速查（`packages/loot`，共 41 条定义）

**通用 11 类**：`safe_large` 大保险 8s/14m · `safe_small` 小保险 2.2s/6m · `drawer_cabinet` 抽屉柜 3s/6m · `suitcase` 手提箱 3.4s/5m · `lab_coat` 实验服 2.4s/3m · `hiking_pack` 登山包 3.4s/5m · `med_kit` 医疗包 2.2s/3m · `crate_weapon` 武器箱 3.6s/8m · `pc_case` 电脑机箱 3.2s/8m · `cash_register` 收银台 2.4s/5m · `plank_crate` 木制板条箱 2.6s/8m

**核心保底**：`quarantine_safe` 隔离保险箱 10s/26m（必出「灰岸核心舱」，保底稀有点不随人数稀释）

**地图特色 22 类**（长搜均为高声纹风险点）：

| 地图 | 容器原型（搜刮秒数 / 声纹半径 m） |
|---|---|
| 旧港区 | `sea_container_loot` 海运集装箱 **12s / 28m** · `customs_lockbox` 海关锁柜 4.2s / 10m · `crane_control_box` 吊机控制箱 3.5s / 12m |
| 雾港站 | `luggage_locker` 2s / 4m · `metro_locker` 2s / 4m · `signal_cabinet` 4s / 10m · `ticket_machine` 3.2s / 6m |
| 潮岸核电站 | `lead_shield_box` **9s / 26m** · `nuclear_canister` **8.5s / 24m** · `reactor_service_box` 4s / 14m · `power_dist_cabinet` 3.8s / 12m |
| 灰岸生物 | `cryo_sample_cabinet` 4.5s / 8m（**需 `key_old_auth` 旧权限密钥**）· `cooler_box` 3s / 5m · `server_rack` 5s / 10m |
| 北岸区 | `heavy_tool_cabinet` 4s / 10m · `machine_tool_box` 5s / 12m · `frozen_hiking_pack` 2.2s / 4m · `victim_belongings` 2s / 4m |
| 对峙港 | `mona_armory_crate` 4.5s / 12m · `ammo_locker` 4.2s / 12m · `oil_sample_can` 4.8s / 16m · `smuggler_stash` 3.5s / 6m |

**旧兼容层 7 条**：`crate_military`、`crate_wood`、`duffel`、`safe`、`medcase`、`red_safe`（红卡房 6.5s/14m）、`corpse_scav`（阵亡者遗体 1.6s/4m）。

---

## 四、坐标系与资产/许可硬约束

### 坐标转换只做一次

1. `.sculta` 文本源：**Z-up、米制、右手系**（武器 `+Y` 为枪口方向）。
2. Sculta 导出 GLB 时已经执行一次 Z-up → Y-up：`(x, y, z)_src → (x, z, -y)_glb`。
3. Three.js 场景、第一人称视模与 Rapier 刚体均直接使用 Y-up 加载 GLB —— **绝不再叠加 `-90°` X 旋转**。

### CC0 素材 vs GPL 构建工具链分离

- **外部素材只使用 CC0-1.0**：地面/墙面/金属/木材/沥青共 5 套 Poly Haven PBR 贴图，来源 URL、作者与 SHA 记录于 [`ASSETS.md`](./ASSETS.md)，许可全文与快照存于 `docs/licenses/`。
- **Sculta（GPL-3.0）与 Hullyeah**：仅在 `tools/assets` 构建脚本中调用，**WASM/库不打包进客户端，也不被 `packages/*` 或 `apps/game` 依赖**。客户端只消费 GLB 网格与纯数值 JSON 凸包点云（`colliders.json`）。
- 架构边界（`packages → 不 import three`、不反向依赖 `apps`、不依赖 GPL 工具）由 `packages/contracts/src/boundaries.test.ts` 自动检查。

---

## 五、操作说明

### 局内外共用设置与自定义键位

- **同一套设置面板**（`ui/settingsPanel.ts`）：大厅右上角/底栏「⚙」与局内右上角「⚙ 设置」（或按 `P`，可自定义）打开完全一致的面板，按参考骨架排版——顶部工具条、左侧 6 个纯 SVG 分类图标（操控 / 触控 / 界面 / 画面 / 音效 / 存档）、右侧设置卡片、底部 4 个 SVG 操作按钮（恢复默认 / 复制分享码 / 导入分享码 / 关闭）。
- **21 项可重绑键位**（`ui/settingsStore.ts`）：覆盖移动、冲刺、蹲伏、跳跃、开镜、开火、换弹、搜刮、背包、地图、药品轮盘、主副武器、4~7 快捷医疗与设置；点击键位按钮后按键盘或鼠标按键完成绑定，冲突时自动交换两动作，HUD 提示与武器格键位标签同步更新。显示标签统一压缩为 ≤3 字符（`W`、`⇧`、`␣`、`RMB`、`1`）。
- **压缩键位分享码**：固定动作顺序 + 64 字符码表，每个动作仅占 1 字符，加 `K1` 前缀与 1 位校验，共 **24 字符**（如 `K1WSADkCq7RFrMHbcefgh6PI`），可一键复制 / 粘贴导入，非法码自动拒绝且不破坏当前配置。
- **开火键跟随手指**：触控设置中开启后，按住开火键拖动时按钮随手指位移（±90px 限幅）并按「拖枪转向」倍率微调视角，松开自动回位；另有触控视角灵敏度、摇杆推满自动冲刺、鼠标灵敏度、血量简略、底部键位提示、准星显隐、渲染分辨率上限与主音量设置，均持久化到 `localStorage`。
- **按键图标 SVG 化**（`ui/svgIcons.ts`）：所有触屏动作键、更多按钮与摇杆冲刺提示均改用统一线性 SVG 图标，替代原中文文字标签。

### 局外页面骨架与新增系统（按 `r.zip` 示例）

局外页面统一采用 `ui/meta/shell.ts` + `meta.css` 的深绿黑渐变 / 斜向光束 / 水平荧光绿光带视觉骨架：顶栏 4 标识 + 10 个 SVG 图标行、底部 5 标签条、**右下角同位置同尺寸荧光绿主 CTA**（大厅「开始行动」、结算页一「下一步」、结算页二「返回大厅」）。入口与页面由 `ui/meta/pages.ts` 管理，数据由 `ui/meta/metaStore.ts` 独立持久化（`gray-zone-meta-v1`，不改动 `ProfileData` 契约）：

| 页面 | 内容 |
|---|---|
| 大厅 | 中央角色几何剪影与斜切衬板、左侧段位横幅与进度信息条、右侧干员卡 + 仓库/交易行/一键战备列表 + 战报、底部标签与右下「开始行动」 |
| 地图选择 | 2×3 地图卡（含港口几何缩略图与封锁地图）、右侧大地图预览 / 分区进度条 / 四项数据 / 六种模式按钮，保留 `map-card-*` 契约 |
| 快捷配装 | 左侧 8 装备槽 + 角色剪影、中间 4 套预设（突击 / 轻装跑刀 / 重装清仓 / 岸线狙击）、右侧武器预览与 4×4 清单，右下「套用配装」自动从仓库取装备并补发弹药医疗 |
| 个人主页 | 金边圆形段位徽章 + 4 列战绩、主力武器与三角勋章位、底部 5 勋章格、右侧角色剪影与圆形三角勋章按钮 |
| 勋章系统（衍生） | 12 枚金/银/铜三角勋章，按真实战绩（首次撤离、击杀、带出估值、红卡撤离、零伤撤离、连撤等）自动解锁并显示进度 |
| 名片系统（衍生） | 4 张倾斜名片卡，随撤离/击杀/段位解锁，切换后展示于个人主页与结算页二 |
| CAT 干员（衍生） | 至少 3 名可解锁角色（默认「微光回收队 · 岚」），展示代号、背景档案与特长，切换后更新大厅/主页/名片剪影配色 |
| 段位系统（衍生） | 7 段阶梯与赛季积分，撤离按击杀与带出估值加分、失败扣分 |
| 结算两页 | 页一简洁结论（绿色光带 `scaleX 0→1` 220ms 快速展开 + 发光大标题 + 时长块 +「下一步」）→ 页二完整名片勋章页（大数值、击杀/伤害、本局新解锁三角勋章、倾斜名片，「返回大厅」）。两页 CTA 同位置同尺寸，单向无回退 |

仓库与交易行仍为独立弹窗（`StashOverlay` / `TraderOverlay`），设置仍为共用 `SettingsPanel`（大厅顶栏图标行或局内右上角进入）。

**独立仓库网格（直接移植 2D `GridContainer` / `dragStore` / `ItemActionPanel` / `ItemSplitDialog` 源码与样式）**：

- **左栏装备槽**：加宽侧栏（5 个装备槽大图展示），支持拖到槽位装备/互换、拖出卸下；不再内嵌 3D 检视预览。
- **中栏容器卡**：口袋 / 背包 / 安全箱均为完整可拖网格，支持容器间直接拖放与单容器「⚏ 整理」。
- **右栏仓库网格**：10×24 紧凑小格子，底部分类 tabs（带计数）与搜索框（筛选不匹配的格子变暗而不移位）。
- **拖拽手感**：按住 180ms 或移动 >12px 起拖，跟手 ghost + 绿/黄（合并）/红（非法）落点预览框，`nearestPlacement` 曼哈顿距离 ≤3 自动吸附，同类未满堆落点自动合并；**R 键旋转**、**Esc 取消**、**Shift+拖动取一半**；触屏端起拖后屏幕底部出现 2D 同款 `DragActionBar` 浮动「⇄ 旋转 / ✕ 取消」条，支持第二根手指点按旋转不松手误放。
- **点按与双击**：双击（500ms 内）按 2D `quickTransfer` 规则快速转移（仓库→优先空装备槽/背包/口袋/安全箱，身上→仓库）；单击（或右键立即）弹出可拖标题栏的 `ItemActionPanel`（装备/换主副枪、→背包/口袋/保险箱/仓库、出售、合并散堆、拆分）；拆分弹出 2D `ItemSplitDialog`（滑条 + 一半/最少/最多，数量守恒）。
- **整理与多选**：右上角「整理」按 2D `arrangeContainer` 规则合并同类散堆、按占地面积降序紧凑重排；「⊞ 多选」支持勾选多组物品后一键批量出售。
- **交易行**：左栏商人货架（`TRADER_STOCK`）支持填数量购买入仓库，右栏仓库物品按耐久折算回收价单件出售或一键出售全部贵重品。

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

- 首图「旧港区」（设定原文见 `docs/settings/map.txt`、`container.txt`）北临雾港海湾码头岸线（岸桥、靠泊集装箱货轮、系泊快艇），西翼为多层集装箱街区与龙门吊群，北翼为海关大楼与围墙仓储大院，中南为旧港区总部办公/宿舍/食堂院落群与「灰岸核心舱」隔离保险箱固定稀缺点。
- 地图采用三层拼装架构：`modules.ts` / `portModules.ts` 定义基础房子（仓库、双层办公楼、小平房、便利店、岗亭、修箱工棚）并拼成仓储大院、集装箱街区、办公院落等模块后旋转复制；东西与南北主干道延伸出围墙外数十米，末端以空气墙与隔离墩收口；相交道路经矩形差集裁切为互不重叠的子矩形，杜绝交叉口共面闪烁。
- 室内家具与露天物资：基础房间与海关大楼内配有电脑办公桌（发光屏幕/键盘/桌面物资）、会议桌笔记本、工业置物货架（层板货箱与架顶物资）、木质书柜、单人床、工作台与超市货架（`wood`/`screen` 材质，合并渲染且零体积重叠）；物资除室内与桌面/货架刷新外，还在码头广场、集装箱巷道、仓库间隙、加油站周边与延伸公路路肩等**露天位置**批量刷新（位于建筑屋顶之外、不占车道，含港口限定的油样罐与走私暗格）。
- **公路关卡 / 北码头**为常驻撤离点；**地下掩体撤离点**默认关闭，需在配电房附近找到电闸并拉下（或按 `F` 激活电闸）后开放。
- 进入开放撤离圈会触发倒计时与屏幕提示；倒计时结束存活即撤离成功。对局时限 25 分钟，超时未撤离按 MIA 结算。

### 搜刮机制：长搜、声纹与上锁

- 按 `F` 对目标容器发起 `startSearch`：快搜容器（≤2.2s）或已搜完容器立即弹出搜刮窗；慢搜容器显示**进度环 + 剩余秒数 + 声纹半径提示**，计时结束后自动开窗。再次按 `F` 可取消搜索。
- 搜刮期间按容器 `noiseRadius` 周期性发出声纹，半径 ≥14m 会高亮警示并吸引附近 AI 前来调查；离开容器过远或开火会自动中断搜索。
- 上锁容器（如低温样本柜需 `key_old_auth`）无钥匙时给出明确锁定提示与音效，持有钥匙后方可开始搜刮。

### 移动端触屏操作与横屏模式

- **强制横屏**：移动端优先尝试 `screen.orientation.lock('landscape')`；不支持原生锁定的浏览器（如 iOS Safari）在竖屏时显示全屏「请横屏游玩」引导与「全屏并锁定横屏」按钮。**竖屏引导期间对局 tick 自动暂停**，转回横屏后继续，不会旋转途中被 AI 击杀。
- **精简合并按钮**：常驻触屏按钮由 15 个减至 **8 个**，且全部换成 SVG 图标——左上 `背包` `地图`，右下 6 键 `开镜`（点按切换）/ `搜刮` / `跳跃` / `切枪`（主副枪合并单键）/ `治疗`（点按=智能选药：自动按止血→回血→手术/止痛优先级选药）/ `开火`（支持「跟随手指」拖动瞄准，可在设置中开关）。
- **药品轮盘（借鉴 2D MedWheel）**：触屏**长按「治疗」键（≥260ms）**呼出环形药品轮盘，滑向目标药品松开使用（桌面端按住 **H** 移动鼠标选择、松开使用，点按 H 不移动则智能选药），金框标出当前状态推荐药。
- **低频收纳与手势合并**：`换弹` 与 `蹲伏` 收进右下「更多 ▾」抽屉，随用随开；独立冲刺键移除，改为**摇杆推向外圈（≥88%）自动冲刺**。
- 手机横屏大厅保留 2D 三栏并排结构：地图 3×2 紧凑卡 + 6 格单行配装摘要，「▶ 开始行动」在 844×390 下无需滚动即可点击；仓库面板为装备槽/携带容器/仓库三栏同屏，触控拖动物品配合浮动 `DragActionBar` 旋转。适配 `env(safe-area-inset-*)` 安全区，禁用双击缩放与橡皮筋滚动，移动端 `devicePixelRatio` 上限 1.25。

### UI 设计（借鉴作者前作 2D 搜打撤）

- **2D 原版春绿主题与 `DELTA_TIERS` 品质色**：大厅与仓库直接移植 2D `app.css` 的 `--brand: #0FF796` 春绿变量与 `1~7` 级品质色板，物品图标沿用 3D 版模型渲染缩略图（`iconFor`）。
- **主页（1:1 还原 2D `Lobby.svelte`）**：`230px minmax(0,1fr) 270px` 三栏 + TopBar/BottomBar，CRT 扫描线与网格纹理背景；主页只放作战记录、地图选择、当前配装摘要、部署点与开始行动，仓库和交易行收进独立弹窗。
- **背包 / 搜刮弹窗**：借鉴 2D `InventoryPanel` 的窄装备轨 + 带尺寸徽标（如 `5×4`）的分区网格卡（安全箱金色边框）+ 底部负重/价值状态条；手机横屏下自动改为左右并排布局减少纵向滚动。
- **稀有度物品卡与结算**：物品按武器青蓝 / 稀有紫 / 钥匙与顶级贵重金 / 普通翡翠绿分级色边；结算页战利品以格子卡片展示。

### AI 强度与出生保护

- 默认 18 秒**出生保护**：期间 AI 不锁定玩家且子弹不对玩家造成伤害；玩家主动开火会提前解除保护。
- AI 改为**视锥感知**（不再 360° 背身瞬锁），视距下调（巡逻 34m / 交战 56m，精锐 44m / 68m），反应延迟与瞄准散布增大、连发长度与射速下调、听到动静步行前往调查，落地与探索节奏更宽松。

---

## 六、验证证据（本机实跑）

### 1. 单元与架构边界测试

```bash
$ pnpm turbo run test --force
 Tasks:    17 successful, 17 total
 Cached:    0 cached, 17 total
```

- 共 **9 个测试包、64 项 Vitest 用例**（`pnpm test` 在 turbo 中展开为 17 个任务含资产前置构建）：契约与边界（8 项，含禁止 `three`/二进制/GPL 依赖检查）、物品（3 项）、库存网格（6 项）、战斗与部位伤害/流血/穿透（7 项）、掉落表确定性（6 项）、地图目录与主题令牌（4 项）、对局 AI/长搜/声纹/上锁/门禁/撤离/死亡与安全箱语义（11 项）、资产管线产物与凸包/坐标/许可检查（4 项）、客户端引擎测试（12 项，其中 Rapier KCC 与部位射线 10 项、装备装卸 2 项）。

### 2. 类型检查与生产构建

```bash
$ pnpm typecheck
 Tasks: 16 successful (tsc --noEmit strict + noUncheckedIndexedAccess + verbatimModuleSyntax)
$ pnpm build --force
 Tasks: 9 successful, 9 total（含 90 个 GLB + 45 组 Hullyeah 凸包 + 5 套 CC0 贴图重建，耗时约 40–50s）
```

`turbo.json` 已显式声明 `@gray-zone/game#build` 依赖 `@gray-zone/assets#build` 并配置各自 `outputs` 缓存目录，避免资产重写与 `vite build` 拷贝 `dist` 并发竞争。

### 3. 真浏览器双局 E2E（`tools/e2e/verify_browser.py`）

在无 GPU 容器内以 `xvfb-run` + 有头 Chromium（ANGLE SwiftShader）执行，最近一次全绿实测结果：

- 商人购买弹药扣款 `₽350,000 → ₽330,200`；仓库 AK74 成功装备副武器槽；红卡放入安全箱。
- 战局内固定步模拟平均耗时 **约 0.85–1.13 ms / tick**（预算 16.6 ms）。
- 旧港区新容器抽查：`sea_container_loot` / `customs_lockbox` / `crane_control_box` 均已布置到位；长搜链路实测 `sea_container_loot`（12s/28m）发出 `searchStarted` + `searchNoise`、HUD 进度环可见、计时递减、`cancelSearch` 中断、计时归零后 `searchFinished` 自动弹出搜刮窗；上锁容器无钥匙被拒并提示、持钥匙可搜。
- 容器搜刮：单件点击 + 全部拿取后容器物品减少、携带物品数增加（自动扩容后背包正常接收）。
- 红卡门解锁成功；激光射线对准 AI 后击杀成功（`kills: 1`），生成遗体容器并打开搜刮。
- 电闸联动验证：拉闸前地下掩体撤离点 `active === false`，拉闸后 `active === true`；站入撤离圈完成倒计时，`status === "extracted"`，`carriedOut` 正常带入、`lost` 为空。
- 第二局超时 MIA：`success === false`，`carriedOut` 仅保留安全箱内 `key_customs`，背包里的伏特加进入 `lost`；回藏身处后原主武器槽清空为 `null`，点击「一键战备配装」后自动配回莫辛纳甘。
- **Console errors = 0，Page errors = 0，Request failures = 0**。

复现命令（需先 `pnpm preview`）：

```bash
xvfb-run -a -s "-screen 0 1600x1000x24" python3 tools/e2e/verify_browser.py
```

### 4. 移动端触屏 E2E（`tools/e2e/verify_mobile.py`）

以 `has_touch=True` 真 Chromium 运行，覆盖 390×844 竖屏与 844×390 横屏切换：

- 竖屏显示强制横屏引导遮罩，切到横屏自动解除，可正常打开/关闭独立仓库面板；战局中途转回竖屏时对局 tick 冻结、触屏层隐藏，回到横屏立即恢复。
- 常驻触屏按钮缩减为 **8 个**；摇杆移动与推满自动冲刺、右侧滑动视角、开镜点按切换、开火耗弹、「更多操作」抽屉内换弹/蹲伏与背包开关全部实测通过。
- 横屏切换后 HUD 与触屏控件均可见，**Console errors = 0，Page errors = 0，Request failures = 0**。

```bash
xvfb-run -a -s "-screen 0 1600x1000x24" python3 tools/e2e/verify_mobile.py
```

### 5. 实机截图（由上述 E2E 直接输出）

| 截图 | 内容 |
|---|---|
| [`01-hideout.png`](./docs/screenshots/01-hideout.png) | 2D 原版大厅（地图卡 + 当前配装摘要 + 开始行动 + 底栏入口） |
| [`01b-trader.png`](./docs/screenshots/01b-trader.png) | 独立交易行面板（左购买右出售） |
| [`01c-stash.png`](./docs/screenshots/01c-stash.png) | 独立仓库面板（装备槽 + 3D 检视 + 口袋/背包/保险箱 + 10×24 网格） |
| [`02-raid-spawn.png`](./docs/screenshots/02-raid-spawn.png) | 战局内海关大楼外腰射视角（CC0 PBR 场景与视模） |
| [`03-ads-view.png`](./docs/screenshots/03-ads-view.png) | MP5 开镜机瞄（照门环居中、受击方向反馈与出血状态） |
| [`03b-ai-closeup.png`](./docs/screenshots/03b-ai-closeup.png) | AI 士兵近景与头顶血条、击杀信息流 |
| [`03c-fullmap.png`](./docs/screenshots/03c-fullmap.png) | `M` 全屏战术地图（地标、门禁、电闸、撤离点） |
| [`04-loot-modal.png`](./docs/screenshots/04-loot-modal.png) | 容器搜刮弹窗（左容器物品，右背包/口袋/安全箱） |
| [`05-red-room.png`](./docs/screenshots/05-red-room.png) | 红卡房内景（重型保险箱组合锁门与把手） |
| [`07-corpse-loot.png`](./docs/screenshots/07-corpse-loot.png) | 搜刮击杀 AI 的遗体 |
| [`09-extract-summary.png`](./docs/screenshots/09-extract-summary.png) | 撤离成功结算（同类物品合并展示、统计写回） |
| [`10-mobile-hideout.png`](./docs/screenshots/10-mobile-hideout.png) | 移动端 844×390 横屏大厅（首屏直见「开始行动」） |
| [`10b-mobile-stash.png`](./docs/screenshots/10b-mobile-stash.png) | 移动端 844×390 横屏独立仓库三栏网格 |
| [`11-mobile-landscape-raid.png`](./docs/screenshots/11-mobile-landscape-raid.png) | 移动端 844×390 横屏战局（虚拟摇杆 + 触屏动作按钮） |

---

## 七、渲染与物理实现要点（二次开发参考）

- **双 Pass 渲染**：主相机渲染世界后 `clearDepth()`，再用独立 FOV（62°）的第一人称视模场景渲染枪械与手臂，避免枪口插墙。每把武器的开镜位置由各自 `.sculta`/GLB 准星特征坐标（`sightY/sightZ`）加微仰角 `pitch` 精确解算到光轴，并控制枪托尾端离眼净空，避免枪托顶面挡住照门。
- **Rapier 物理**：静态墙体/道具凸包 + 动态门刚体；角色为胶囊 KCC（`computeColliderMovement` 滑动 + 重力 + 落地吸附），命中判定用七部位 kinematic 传感器碰撞体配 `castRayAndGetNormal`（**不能**传 `EXCLUDE_SENSORS`）；墙体视线检测（LOS）只过滤 `G_STATIC` 碰撞组。
- **性能关键点**：固定 60Hz tick 内只调用一次 `world.step()`，不在每个 bot 移动后调用 O(N) 的 `propagateModifiedBodyPositionsToColliders()`，而是按需直接 `setNextKinematicTranslation`；避免全量物理重传播导致的毫秒级掉帧。
- **音频**：`src/engine/audio.ts` 用 Web Audio 振荡器/噪声缓冲/滤波器合成枪声（随距离衰减、延迟与低通）、脚步、换弹、命中、受伤、搜刮、购买、开门、拉闸、治疗、撤离与阵亡音效，零外部音频文件。
