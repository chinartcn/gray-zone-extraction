# 灰区突围 · 当前进度与后续工作计划（HANDOVER）

> 更新时间：本次提交时刻
> 用途：把「已经跑通的成果」和「还没做完的部分」明确分开，便于任何人接手继续开发。
> 状态标记：✅ 已完成并有绿灯证据 · 🟡 进行中/部分完成 · ⬜ 未开始

---

## 一、一句话现状

《灰区突围》（Gray Zone Extraction）是一个跑在浏览器里的 **搜打撤（loot → shoot → extract）3D 射击** 原型：
一个可完整对局的 TypeScript + three.js + Rapier 单体应用，配一套 pnpm/Turborepo 的确定性模拟内核与自建资产管线。
**上一轮交付（功能完整版）已经全绿**：51 项单测 / 14 个测试任务、严格类型检查、全量构建、真浏览器双局 E2E（0 报错）。
**本轮新增需求**（多地图 + 容器目录 + 可复用 UI/美术 + 移动端适配）**只完成了一半**，本文件记录断点位置。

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
| 资产管线接入生成器 | 🟡 | `build-assets.mjs` 已改为自动先生成 `.sculta` 再合并进 `MODEL_REGISTRY`；**全量 90 个模型的导出/凸包/图标/清单尚未完整跑通一次（需复跑确认）** |

---

## 三、还没做完的部分 ⬜（按优先级排序）

### P0 · 必须先做（否则仓库处于「半成品」状态）

1. **跑通并验证新资产管线**
   - 执行 `pnpm assets`，确认 90 个 `.sculta` 全部导出 GLB、生成 `colliders.json` 凸包、`assets-manifest.json` 条目齐全。
   - 核对 `packages/loot` 里 29 类容器的 `modelKey` 与生成器注册名 **一一对应**（目前是人工对齐，可能存在错配 → 客户端加载不到模型会走 fallback）。
   - 核对新增物品的 `modelKey`（`item_*` 系列）是否都有对应 GLB，否则图标退化成 fallback SVG。

2. **客户端接入新搜刮玩法（数据层已就绪，表现层未接）**
   - `apps/game/src/main.ts`：`F` 键交互改为「按容器类型发 `startSearch`」，长搜条 UI（剩余秒数 + 进度环）、短容器快搜。
   - 接入 `searchStarted / searchFinished / searchNoise / searchCancelled` 四个事件：搜刮音效、长搜完成提示、被 AI 听到时的脚步声反馈。
   - 上锁容器（低温样本柜等）没有对应钥匙时给出明确提示。

3. **修复因「容器原型改名」造成的旧引用**
   - `crate_wood → plank_crate`、`medcase → med_kit`、`red_safe`（`loot/safe` 复用）等旧 ID 已保留兼容层，但地图布局 `apps/game/src/world/mapLayout.ts` 仍需把新容器（海运集装箱/海关锁柜/吊机控制箱）布置进旧港区。

### P1 · 用户明确点名的三项

4. **可复用 UI 组件库**（当前 UI 是 `ui/hud.ts / modals.ts / hideout.ts / format.ts` 各写各的）
   - 抽出：`Button / Panel / Modal / Tabs / ItemGrid / ItemCard / Tooltip / ProgressBar / EmptyState / Toast`。
   - 藏身处、局内搜刮、局内背包、全屏地图、结算页 **统一改用同一套组件**，保证跨页面视觉一致。

5. **可复用美术体系**
   - 主题令牌已放在 `@gray-zone/maps`（色板/材质规则），但表现层 `assets/models.ts` 的材质分类仍是硬编码正则 → 改为读主题令牌。
   - 场景美术抽象：集装箱堆场/仓库/总部/吊机/海关「可复用模块」，让后续 5 张地图复用同一套模块拼装。

6. **移动端适配**（完全未开始 ⬜）
   - 虚拟摇杆（左下）、右侧拖动看视角、开火/开镜/跳跃/蹲伏/换弹/交互/切枪/用药 触屏按钮。
   - 响应式布局：横竖屏、小屏（≤430px）下藏身处/弹窗/物品网格/地图可点可用。
   - `devicePixelRatio` 上限、`env(safe-area-inset-*)` 安全区、禁用双击缩放与橡皮筋滚动。

### P2 · 收尾与文档

7. **测试与验证闭环**
   - `pnpm turbo run test --force` 全绿（新增容器/搜刮/地图包的单测）。
   - `pnpm typecheck`、`pnpm build` 全绿。
   - 桌面 E2E（`tools/e2e/verify_browser.py`）扩展：长搜条、上锁容器、29 类容器随机抽查。
   - **新增移动端 E2E**：Playwright 触屏事件（摇杆拖拽、按钮点击、横竖屏切换）必须真的驱动游戏状态。

8. **文档同步**
   - `README.md`：补新地图目录、容器目录（29 类速查表）、移动端操作说明。
   - `ASSETS.md` + `docs/licenses/`：新增 46 个模型的哈希/许可快照，重新生成。
   - 各包 `AGENTS.md`：新增 `@gray-zone/maps` 已有，`apps/game` 补充「搜刮/声纹/移动端」章节。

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
pnpm assets          # Sculta → GLB + 凸包 + 清单（本轮新增 46 个模型，需重新验证）
pnpm test            # turbo run test（含边界测试）
pnpm typecheck       # strict + noUncheckedIndexedAccess + verbatimModuleSyntax
pnpm build           # 生产构建
pnpm preview         # 预览 http://localhost:4173/

# 真浏览器双局 E2E（需 xvfb）
xvfb-run -a -s "-screen 0 1600x1000x24" python3 tools/e2e/verify_browser.py
```

---

## 六、交接建议顺序（最快回到「全绿可玩」）

1. 跑 `pnpm assets`，把 90 个模型的导出/凸包/清单问题修完 → 资产层稳定。
2. `main.ts` 接搜刮/声纹/上锁 + 地图布局补新容器 → 玩法闭环。
3. 跑 `pnpm test --force` + `pnpm build` + 桌面 E2E → 回到全绿。
4. 再按 P1 做 UI 组件库 → 美术抽象 → 移动端，并补移动端 E2E。
5. 最后同步 README / ASSETS.md / AGENTS.md。

> 本文件在每次提交时都会被引用，方便从 GitHub 历史里追溯「做到哪一步」。
