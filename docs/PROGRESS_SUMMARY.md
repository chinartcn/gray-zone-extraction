# 灰区突围 · 阶段成果总结（PROGRESS SUMMARY）

> 仓库：`https://github.com/chinartcn/gray-zone-extraction`  
> 分支：`main`（首次推送）  
> 规模：**205 个受版本管理的文件** · TypeScript/JS **≈11.9k 行** · **90 个 Sculta 建模源** · 7 个共享包 + 1 个客户端 + 2 套工具

---

## 一、项目是什么

《灰区突围》是一个**跑在浏览器里的搜打撤（loot → shoot → extract）3D 射击**原型：

- **藏身处**整备装备（仓库/安全箱/商人买卖）→ 进入战局
- 战局内 **搜刮容器 → 与 AI 交火 → 抢在倒计时内撤离**
- 撤离成功带出战利品，死亡/MIA 丢失除安全箱外的一切
- 全程 **确定性**：同一 seed + 同一操作序列 = 同一结果

技术栈：`three.js 0.187.0` + `@dimforge/rapier3d-compat 0.21.0` + TypeScript 严格模式 + pnpm/Turborepo + Vitest。  
建模走 `Sculta`（文本 `.sculta` → GLB），碰撞凸包走 `Hullyeah`，优化走 `gltf-transform`，外部贴图仅 **CC0**。

---

## 二、已经跑通并有绿灯证据的部分 ✅

| 维度        | 证据                                                                                                                       |
| --------- | ------------------------------------------------------------------------------------------------------------------------ |
| 单元 + 边界测试 | `pnpm turbo run test --force`：**14/14 任务通过、0 缓存命中**，8 个测试包 **51 项 Vitest 用例全绿**                                          |
| 严格类型检查    | `pnpm typecheck` 14 任务通过（`strict` + `noUncheckedIndexedAccess` + `verbatimModuleSyntax`）                                 |
| 生产构建      | `pnpm build` 全绿                                                                                                          |
| 资产管线      | **90 个 GLB 模型**（其中 **45 个带 Hullyeah 凸包**）+ 5 套 CC0 PBR 贴图，用时 **44.0s**；模型键与容器/物品引用 **零缺失**                               |
| 真浏览器 E2E  | `tools/e2e/verify_browser.py`（xvfb + Chromium/SwiftShader）：**双局全流程 0 console / 0 page / 0 request 错误**，固定步 **≈1ms/tick** |
| 性能        | 21 个 AI 同场，固定步平均 0.81–1.16ms/tick                                                                                        |

### E2E 已实测跑通的玩法链路

藏身处购买扣款 → 装备副武器 → 局内开箱拿取 → 刷红卡解锁门禁 → 视线内击杀 AI 并搜刮遗体 →  
拉闸前撤离点关闭 / 拉闸后开放 → 成功撤离（带出 140 件、遗失 0）→ 结算写回存档 →  
第二局 MIA 仅保留安全箱内物资 → 一键战备自动配枪。

---

## 三、本轮新增需求的完成度

用户新增需求：**「实现第一个地图 + 各种容器，把 UI / 美术抽成可复用，移动端适配」**。

| 子项           | 状态 | 交付物                                                                                     |
| ------------ | -- | --------------------------------------------------------------------------------------- |
| 容器目录（29 类）   | ✅  | `packages/loot`：通用 11 种 + 隔离保险箱 + 6 张地图 22 个特色容器，每类带格子尺寸、长搜/快搜秒数、声纹半径、交互距离、上锁钥匙、掉落表、保底池 |
| 掉落表          | ✅  | 31 张表，支持「必出」与「保底稀有点不稀释」两级机制                                                             |
| 搜刮内核         | ✅  | `packages/raid`：长搜计时、搜刮声纹（半径驱动 AI 听觉/调查）、上锁容器校验、离开过远/开火自动中断                             |
| 物品库扩充        | ✅  | 新增港务密钥、旧权限密钥、工业零件、电子件、生物样本、走私货、情报清单、灰岸核心舱                                               |
| 地图数据包        | ✅  | 新包 `@gray-zone/maps`：6 张地图元数据、势力设定、灰潮周期脉冲、美术主题令牌（零 three/DOM 依赖，过边界测试）                  |
| 美术参数化        | ✅  | `sculta-parts.mjs` 可复用部件库 + `gen-sculta.mjs` 参数化生成 **46 个新容器/物品模型**；管线自动生成→导出→凸包→清单     |
| UI 组件库       | ⬜  | 当前仍是各页面各写各的，需抽 `Button/Panel/Modal/Tabs/ItemGrid/ItemCard/Tooltip/ProgressBar/Toast`    |
| 美术主题化        | 🟡 | 令牌已在 `@gray-zone/maps`，但 `assets/models.ts` 的材质分类仍是硬编码正则，未读令牌                           |
| 移动端适配        | ⬜  | 虚拟摇杆、触屏视角、触屏按钮、响应式布局、DPR/安全区均未开始                                                        |
| 首图（旧港区）新容器布置 | ⬜  | 数据与模型已就位，尚未摆进场景                                                                         |

> 完整待办清单、优先级与风险提示见 **[`docs/HANDOVER.md`](./HANDOVER.md)**。



---

## 四、关键工程约束（务必遵守）

1. **坐标**：Sculta 源 Z-up 米制右手系 → GLB 导出时转换一次到 Y-up；运行时**禁止**再叠 `-90°` X 旋转。
2. **许可分离**：Sculta / Hullyeah 为 GPL-3.0，**仅构建期**使用；客户端只加载 GLB + 纯数值凸包 JSON；外部素材仅 CC0 且必须留许可快照。
3. **包边界**：`packages/*` 禁止 import `three`、DOM、二进制资产，禁止循环依赖（`packages/contracts` 边界测试强制）。
4. **确定性**：随机一律走种子 PRNG，禁止 `Math.random()`。
5. **性能**：固定步 ≈1ms/tick；禁止在 tick 内做 O(世界规模) 物理刷新。

---

## 五、本地复现

```bash
pnpm install
pnpm assets      # Sculta → GLB + 凸包 + 清单（90 个模型，约 44s）
pnpm test        # 14 个测试任务
pnpm typecheck
pnpm build
pnpm preview     # http://localhost:4173/

# 真浏览器双局 E2E（容器内需要 xvfb）
xvfb-run -a -s "-screen 0 1600x1000x24" python3 tools/e2e/verify_browser.py
```

操作：`WASD` 移动 · `Shift` 冲刺 · `C` 蹲 · `Space` 跳 · 左键射击 · 右键开镜 · `F` 交互/搜刮 ·  
`Tab` 背包 · `M` 地图 · `R` 换弹 · `1/2` 切枪 · `4–7` 快捷用药。

---

## 六、截图索引（实机）

| 文件                                        | 内容                        |
| ----------------------------------------- | ------------------------- |
| `docs/screenshots/01-hideout.png`         | 藏身处：仓库 / 装备 / 商人 / 3D 检视台 |
| `docs/screenshots/02-raid-spawn.png`      | 战局出生点 + 第一人称武器            |
| `docs/screenshots/03-ads-view.png`        | 开镜视角（照门环居中）               |
| `docs/screenshots/03b-ai-closeup.png`     | AI 角色近景                   |
| `docs/screenshots/03c-fullmap.png`        | 全屏地图                      |
| `docs/screenshots/04-loot-modal.png`      | 容器搜刮面板                    |
| `docs/screenshots/05-red-room.png`        | 红房（保险箱 / 门禁）              |
| `docs/screenshots/07-corpse-loot.png`     | 遗体搜刮                      |
| `docs/screenshots/09-extract-summary.png` | 撤离成功结算                    |
