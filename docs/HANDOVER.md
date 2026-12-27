# 灰区突围 · 当前进度与后续工作计划（HANDOVER）

> 更新时间：2026-12-27（本轮续开发完成）
> 用途：把「已经跑通的成果」和「还没做完的部分」明确分开，便于任何人接手继续开发。
> 状态标记：✅ 已完成并有绿灯证据 · 🟡 进行中/部分完成 · ⬜ 未开始

---

## 一、一句话现状

《灰区突围》（Gray Zone Extraction）是一个跑在浏览器里的 **搜打撤（loot → shoot → extract）3D 射击** 原型：
一个可完整对局的 TypeScript + three.js + Rapier 单体应用，配一套 pnpm/Turborepo 的确定性模拟内核与自建资产管线。
**上一轮交付（功能完整版）已经全绿**：51 项单测 / 14 个测试任务、严格类型检查、全量构建、真浏览器双局 E2E（0 报错）。
**本轮续开发已把新增需求全部收尾**：90 个 GLB / 45 组凸包全量跑通、61 项单测 / 17 个测试任务、严格类型检查、全量构建、桌面双局 E2E（含长搜/声纹/上锁/新容器）与移动端触屏 E2E 均 0 报错。本文件保留任务清单与工程约束供后续接手参考。

---

## 二、已完成且有绿灯证据的部分 ✅

### 2.1 工程底座

| 模块 | 位置 | 状态 |
|---|---|---|
| 共享契约（零运行时依赖） | `packages/contracts` | ✅ `ItemId / ModelKey / RaidId / Seed / WeaponStats / Shot / DamageEvent / LootRoll / ExtractionResult / SaveSnapshot` |
| 物品库 | `packages/items` | ✅ 武器/弹药/护甲/医疗/钥匙/贵重物 |
| 库存网格（Tarkov 式格子背包） | `packages/inventory` | ✅ 自动放置 `autoAdd` / 容量校验 |
| 战斗（部位伤害/流血/穿透） | `packages/combat` | ✅ |
| 掉落表（确定性抽卡） | `packages/loot` | ✅ `prngAlea(seed|sourceId|tableId)` 可复现 |
| 确定性对局内核 | `packages/raid` | ✅ `stepRaid(state, dtSec, commands, port): RaidEvent[]`，纯 JSON 状态、可种子复现 |
| 浏览器客户端 | `apps/game` | ✅ FPS + 藏身处 + 搜刮 + 背包 + 地图 + 结算 |
| 资产管线 | `tools/assets` | ✅ Sculta(`.sculta` 文本) → GLB、Hullyeah 凸包、gltf-transform 优化、CC0 贴图 |
| 真浏览器 E2E | `tools/e2e/verify_browser.py` | ✅ xvfb + Chromium(SwiftShader WebGL) 双局全流程，0 console / 0 page / 0 request 错误 |

### 2.2 上一轮已修好的关键问题

- Rapier KCC 墙体穿透（测试世界缺地板导致玩家掉到墙底以下）。
- 每 bot 每 tick 调 `propagateModifiedBodyPositionsToColliders()` 导致 20ms+/tick → 降到 **≈1ms/tick**。
- 机器人集中流血减员：AI 自疗移出「有目标才自愈」分支 + 流血速率 1.5→0.9 HP/s。
- 第一人称开镜：按各枪 `.sculta` 真实准星坐标解算枪位 + 微仰角 + 枪托离眼净空，5 把枪实机截图确认环心居中。
- 材质过曝发白（金属度 + 环境光 + 曝光三者叠加）→ 统一「深色线性色」材质规则。
- `pnpm build` 资产竞态：`turbo.json` 补 `@gray-zone/game#build → @gray-zone/assets#build` 依赖与 `outputs`，修好 `dist` 只剩 5/44 个 GLB 的问题。

### 2.3 本轮（新增需求）已完成的部分 ✅ / 🟡

| 交付项 | 状态 | 说明 |
|---|---|---|
| 物品库扩充 | ✅ | 新增港务密钥/旧权限密钥、工业零件（轴承/铜/线圈/燃油）、电子件（硬盘/电路板/无线电）、生物样本（血清/培养组）、走私货、情报清单、**灰岸核心舱** |
| 容器目录扩展 | ✅ | `packages/loot` 现含 **29 类容器原型**：通用 11 种 + 隔离保险箱 + 6 张地图 22 个特色容器；每类带 `gridWidth/Height`、`searchSec`（长搜/快搜）、`noiseRadius`（声纹半径）、`interactRange`、`sizeMeters`、`lockedByKeyId`、掉落表、保底池 |
| 掉落表扩展 | ✅ | 31 张表，支持 `guaranteed`（必出）、`floorPool/floorRolls`（保底稀有点不随人数稀释） |
| 对局内核：搜刮计时 + 声纹 + 上锁校验 | ✅ | `packages/raid` 新增 `searchTask`、`startSearch/cancelSearch` 命令、`searchStarted/searchFinished/searchNoise/searchCancelled` 事件；AI 听觉按声纹半径过滤 |
| 地图数据包 | ✅ | 新包 `@gray-zone/maps`：6 张地图元数据（旧港区/雾港站/潮岸核电站/灰岸生物实验区/北岸工业区/对峙港）、势力设定、灰潮周期脉冲函数、美术主题令牌；**零 three/DOM 依赖**（过边界测试） |
| 美术部件库 + 参数化生成器 | ✅ | `tools/assets/scripts/sculta-parts.mjs`（可复用部件函数）+ `gen-sculta.mjs`（参数化拼装 46 个新容器/物品模型源） |
| 资产管线接入生成器 | ✅ | `pnpm assets` 全量跑通：90 个 GLB、45 组 Hullyeah 凸包、5 套 CC0 贴图、`assets-manifest.json` 与 `ASSETS.md` 同步；代码内 `modelKey` 零缺失 |

---

## 三、本轮已完成的待办 ✅（按原优先级排序）

### P0 · 半成品收尾

1. **跑通并验证新资产管线** ✅
   - `pnpm assets` 全量跑通：90 个 `.sculta` → 90 个 GLB（45 组 Hullyeah 凸包）、`colliders.json`、`assets-manifest.json`、`ASSETS.md` 齐全。
   - 已脚本核对 `packages/loot` 41 条容器原型与 `packages/items` 全部 `modelKey`：**缺失 0**。
   - 顺带修复 `packages/raid/src/step.ts` 遗漏的 `ItemId` 类型导入（原 `pnpm typecheck` 失败点）。

2. **客户端接入新搜刮玩法** ✅
   - `apps/game/src/main.ts`：`F` 交互改为发 `startSearch`；`ui/hud.ts` 新增长搜进度环 + 剩余秒数 + 声纹半径提示；`engine/audio.ts` 新增 `searchStart/searchNoise/searchFinish/searchCancel/locked`。
   - 接入 `searchStarted / searchFinished / searchNoise / searchCancelled` 四事件：声纹音效、大半径警示、完成自动开窗、取消/离开过远/开火中断提示。
   - 上锁容器无钥匙时明确提示所需钥匙名与锁定音效。

3. **修复容器原型改名与首图布置** ✅
   - `mapLayout.ts` 中 `crate_wood → plank_crate`、`medcase → med_kit`，保留旧兼容层。
   - 旧港区已布置：海运集装箱 ×2、海关锁柜 ×2、吊机控制箱、大保险、小保险、抽屉柜、手提箱、电脑机箱、收银台、登山包等 15 处新容器。

### P1 · 用户明确点名的三项

4. **可复用 UI 组件库** ✅
   - 新增 `apps/game/src/ui/components.ts`：`Button / Panel / Modal / Tabs / ItemGrid / ItemCard / Tooltip / ProgressBar / EmptyState / Toast`。
   - `hideout.ts / modals.ts / summary.ts / hud.ts / main.ts` 统一改用同一套组件，保留全部 `data-act` / `data-testid` 契约。

5. **可复用美术体系** ✅
   - `@gray-zone/maps` 的 `MapArtTheme` 扩展材质分类正则与线性色令牌；`assets/models.ts`、`world/sceneBuilder.ts`、`main.ts` 全部改读主题令牌（旧港区视觉数值保持不变）。
   - 新增 `apps/game/src/world/modules.ts`：建筑门窗切分、坡道、集装箱堆场、隔离墩/汽车/沙袋掩体线、容器放置器；`mapLayout.ts` 改为组合这些模块。

6. **移动端适配** ✅
   - 新增 `apps/game/src/ui/touchControls.ts`：虚拟摇杆、右侧滑动视角、开火/开镜/搜刮/换弹/跳跃/蹲伏/冲刺/切枪/快捷用药/背包/地图触屏按钮。
   - `index.html` 视口禁缩放 + `viewport-fit=cover`；`styles.css` ≤900px/≤430px 响应式、藏身处三栏分页、弹窗自适应、安全区、DPR 上限 1.25、禁橡皮筋滚动。

### P2 · 收尾与文档

7. **测试与验证闭环** ✅
   - `pnpm turbo run test --force`：**17/17 任务、61 项用例全绿**；`pnpm typecheck` 16/16；`pnpm build` 9/9。
   - 桌面 E2E 扩展：长搜进度/声纹/中断/自动开窗、上锁容器拒绝与放行、旧港区 3 类新容器抽查，0 报错。
   - 新增 `tools/e2e/verify_mobile.py`：摇杆拖拽 2.66m、视角 yaw 变化、触屏开火弹药 30→27、横竖屏切换，0 报错。

8. **文档同步** ✅
   - `README.md`：补 6 张地图目录、41 条容器原型速查、长搜/声纹/上锁说明、移动端操作与双 E2E 证据、10/11 号移动端截图。
   - `ASSETS.md`：由 `pnpm assets` 自动重生成 90 个模型哈希清单；`docs/licenses/` 保持 CC0 快照。
   - `apps/game/AGENTS.md`：补充搜刮/声纹/主题令牌/组件库/场景模块/移动端章节。

---

## 四、已知风险 / 坑（接手前先读） ⚠️

1. **坐标约定**：Sculta 源是 **Z-up 米制右手系**，导出 GLB 时已转换一次到 Y-up；运行时 **禁止** 再叠加 `-90°` X 旋转。
2. **许可分离**：Sculta / Hullyeah 是 GPL-3.0，**只在 `tools/assets` 构建期使用**；客户端只加载 GLB 与纯数值凸包 JSON；外部贴图仅 CC0 且必须记录来源与许可快照。
3. **边界约束**：`packages/*` 之间不得循环依赖；`packages/*` **禁止** import `three`、DOM、二进制资产（`packages/contracts` 的边界测试强制）。
4. **确定性**：任何随机都必须走 `packages/raid` 的种子 PRNG，不能用 `Math.random()`，否则无法按种子复现。
5. **性能红线**：固定步平均 ≈1ms/tick；不要在 tick 内做 O(世界规模) 的物理刷新或重建网格。
6. **本容器内 WebGL**：标准 headless Chromium 会失败；必须 `xvfb-run -a -s "-screen 0 1600x1000x24"` + `--use-angle=swiftshader --enable-unsafe-swiftshader` 且 `headless=False`。

---

## 五、复现命令（当前可用）

```bash
pnpm install
pnpm assets          # Sculta → GLB + 凸包 + 清单（90 模型 / 45 组凸包）
pnpm test            # turbo run test（17 任务 / 61 项用例，含边界测试）
pnpm typecheck       # strict + noUncheckedIndexedAccess + verbatimModuleSyntax
pnpm build           # 生产构建
pnpm preview         # 预览 http://localhost:4173/

# 真浏览器桌面双局 + 移动端触屏 E2E（需 xvfb）
xvfb-run -a -s "-screen 0 1600x1000x24" python3 tools/e2e/verify_browser.py
xvfb-run -a -s "-screen 0 1600x1000x24" python3 tools/e2e/verify_mobile.py
```

---

## 六、下一步建议（本轮已全绿）

1. 后续 5 张地图可复用 `world/modules.ts` + `@gray-zone/maps` 主题令牌逐张实装（当前旧港区已可玩，其余标记封锁待开放）。
2. 长搜/声纹玩法已接通，可继续扩展容器处决动画、搜刮音频层次与上锁钥匙消耗策略。
3. 移动端已通过触屏 E2E，可进一步在真机验证手势灵敏度与横屏 HUD 布局细节。

> 本文件在每次提交时都会被引用，方便从 GitHub 历史里追溯「做到哪一步」。
