# @gray-zone/raid

## 职责
- 对局权威仿真核心（纯 TypeScript、可序列化 `RaidState`、固定 tick 步进 `stepRaid(state, dtSec, commands, port)`），不直接碰渲染或物理引擎。
- 玩家与 AI 共用 `Combatant`（血量、装备、备弹、换弹计时、定时打药、耐力、后坐热量）。
- AI FSM（`patrol` / `investigate` / `engage`）：视觉（`port.hasLineOfSight`）、听觉（近期枪声）、阵营敌对（scav / raider / player 三方）、反应延迟、点射节奏、横移、低血打药自救。
- 交互：尸体/箱子搜刮与取出放回、门禁卡解锁（安全箱携带也有效）、电闸激活开关撤离点、撤离圈倒计时、超时 MIA、阵亡 KIA 掉落全部携带物到遗体容器。
- 结算与档案：契约 `ExtractionResult`（`carriedOut`/`lost` 规则见契约注释）、`ProfileData`（资金、仓库、身上配装、生涯统计）、交易买卖、一键配装、破产低保、`SaveSnapshot`（version=1）序列化与严格清洗校验。

## 边界与端口
- **禁止** `import three`、Rapier、二进制资产或浏览器 `localStorage`。
- 世界碰撞/射线通过 `RaidWorldPort` 注入：
  - `castShot(shot, maxDist, ignoreTargetId)`：由表现层（Rapier 物理射线）执行并返回最近命中点与 `targetId`/`hitPart`。
  - `hasLineOfSight(fromEye, toEye)`：静态世界遮挡判断。
  - `moveCharacter?(id, from, to)`：可选，AI 碰撞位移求解（未提供时直接积分，便于纯 Node 测试）。
- 玩家物理位置与视角由表现层每帧同步（位置写入 `player.position` / `speedMps` / `sprintIntent`，视角通过 `look` 命令）。

## 命令
- 测试：`pnpm turbo run test --filter=@gray-zone/raid`
