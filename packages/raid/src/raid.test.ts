import { describe, expect, it } from 'vitest'
import { dist3, norm3, rayAabbDistance, sub3, type Vec3 } from '@gray-zone/contracts'
import { autoAdd, createLoadout, type GridContainer, type Loadout, makeGrid } from '@gray-zone/inventory'
import {
  applyRaidToProfile,
  autoKitFromStash,
  buyFromTrader,
  createDefaultProfile,
  createRaidState,
  equipFromStash,
  profileToSnapshot,
  sellStashItem,
  snapshotToProfile,
  stepRaid,
  stowLoadoutToStash,
  type RaidSetup,
  type RaidState,
  type RaidWorldPort,
} from './index.js'

/** 构造可控的测试世界：可配置矩形墙障碍与可命中的角色胶囊 */
function makeMockPort(opts?: { walls?: { min: Vec3; max: Vec3 }[] }) {
  const walls = opts?.walls ?? []
  const rayDistToWalls = (origin: Vec3, dir: Vec3): number => {
    let best = Infinity
    for (const w of walls) {
      const d = rayAabbDistance(origin, dir, w.min, w.max)
      if (d !== null && d < best) best = d
    }
    return best
  }

  return (stateGetter: () => RaidState): RaidWorldPort => ({
    hasLineOfSight(fromEye, toEye) {
      const diff = sub3(toEye, fromEye)
      const d = Math.hypot(diff[0], diff[1], diff[2])
      return rayDistToWalls(fromEye, norm3(diff)) >= d - 0.2
    },
    castShot(shot, maxDist, ignoreId) {
      const state = stateGetter()
      const wallD = rayDistToWalls(shot.origin, shot.direction)
      let best: { t: number; id: string; part: string } | null = null
      const targets = [state.player, ...state.bots]
      for (const t of targets) {
        if (t.id === ignoreId || !t.health.alive) continue
        // 用头/胸两个球近似部位判定
        const parts: { part: string; c: Vec3; r: number }[] = [
          { part: 'head', c: [t.position[0], t.position[1] + 1.62, t.position[2]], r: 0.2 },
          { part: 'thorax', c: [t.position[0], t.position[1] + 1.2, t.position[2]], r: 0.32 },
        ]
        for (const p of parts) {
          const oc = sub3(shot.origin, p.c)
          const b = oc[0] * shot.direction[0] + oc[1] * shot.direction[1] + oc[2] * shot.direction[2]
          const c = oc[0] ** 2 + oc[1] ** 2 + oc[2] ** 2 - p.r * p.r
          const disc = b * b - c
          if (disc >= 0) {
            const hitT = -b - Math.sqrt(disc)
            if (hitT >= 0 && hitT < maxDist && (!best || hitT < best.t)) {
              best = { t: hitT, id: t.id, part: p.part }
            }
          }
        }
      }
      if (best && best.t < wallD) {
        return {
          point: [shot.origin[0] + shot.direction[0] * best.t, shot.origin[1] + shot.direction[1] * best.t, shot.origin[2] + shot.direction[2] * best.t],
          distance: best.t,
          targetId: best.id,
          hitPart: best.part,
        }
      }
      if (wallD < maxDist) {
        return {
          point: [shot.origin[0] + shot.direction[0] * wallD, shot.origin[1] + shot.direction[1] * wallD, shot.origin[2] + shot.direction[2] * wallD],
          distance: wallD,
          targetId: null,
        }
      }
      return null
    },
  })
}

function baseSetup(lo?: Loadout): RaidSetup {
  return {
    raidId: 'raid-test-1',
    seed: 'unit-test-seed',
    playerSpawn: [0, 0, 0],
    playerYaw: 0,
    playerLoadout: lo ?? createDefaultProfile().loadout,
    durationSec: 120,
    containerSpawns: [{ sourceId: 'crate-1', archetypeId: 'crate_military', position: [2, 0, -4] }],
    extractions: [
      { id: 'ex-always', name: '公路撤离点', position: [10, 0, 0], radius: 5, requiredSec: 4, condition: { type: 'always' } },
      { id: 'ex-switch', name: '地下掩体', position: [-20, 0, 0], radius: 5, requiredSec: 6, condition: { type: 'switch', switchId: 'sw-1' } },
    ],
    switches: [{ id: 'sw-1', name: '锅炉房电闸', position: [-5, 0, -5] }],
    doors: [{ id: 'door_customs_red', name: '档案室门禁', position: [0, 0, -10], keyItemId: 'key_customs' }],
    botSpawns: [],
  }
}

function runTicks(state: RaidState, port: RaidWorldPort, seconds: number, cmdsAtFirstTick: Parameters<typeof stepRaid>[2] = []): void {
  const dt = 0.05
  const steps = Math.round(seconds / dt)
  for (let i = 0; i < steps && state.status === 'active'; i++) {
    stepRaid(state, dt, i === 0 ? cmdsAtFirstTick : [], port)
  }
}

describe('对局完整闭环：射击击杀 -> 舔包搜刮 -> 撤离带出', () => {
  it('玩家射击击杀 AI、搜刮尸体、进入撤离点完成撤离并带回收益', () => {
    const testLo = createDefaultProfile().loadout
    testLo.primary = { uid: 'm4-test', itemId: 'wpn_m4a1', x: 0, y: 0, rotated: false, count: 1, ammoLoaded: 30, ammoItemId: 'ammo_556_a1' }
    testLo.pockets = autoAdd(testLo.pockets, { itemId: 'ammo_556_a1', count: 60 }, 'm4-am').grid
    testLo.bag = makeGrid(5, 4)
    const state = createRaidState({
      ...baseSetup(testLo),
      botSpawns: [{ position: [0, 0, -8] }],
    })
    // 固定把 bot 放在正前方并关闭其反击（通过移除 ai 思考由外部清掉 trigger）
    const bot = state.bots[0]!
    bot.ai!.reactionTimer = 999
    const getter = () => state
    const port = makeMockPort()(getter)

    // 瞄准 bot 胸腔 (0, 1.2, -8)，枪口 (0, 1.62, 0)
    const dir = norm3([0, 1.2 - 1.62, -8])
    // 多次扣扳机直到击杀（全自动按住即可）
    const events = runTicksCollect(state, port, 6, [
      { type: 'look', yaw: 0, pitch: Math.asin(dir[1]) },
      { type: 'trigger', held: true, ads: true },
    ], [0, 0, -8])
    expect(events.some((e) => e.type === 'killed' && e.victimId === bot.id)).toBe(true)
    expect(state.stats.kills).toBe(1)
    const corpse = state.containers.find((c) => c.corpseOfId === bot.id)
    expect(corpse).toBeDefined()
    expect(corpse!.grid.items.length).toBeGreaterThan(0)

    // 搜刮尸体全部拿取
    const bagBefore = state.player.loadout.bag.items.length
    stepRaid(state, 0.05, [{ type: 'takeAllFromContainer', sourceId: corpse!.sourceId }], port)
    const totalAfter = state.player.loadout.bag.items.length + state.player.loadout.pockets.items.length + state.player.loadout.secure.items.length
    expect(totalAfter).toBeGreaterThan(0)
    expect(bagBefore >= 0).toBe(true)
    expect(corpse!.searched).toBe(true)

    // 把玩家挪到常开撤离点并等待倒计时结束
    state.player.position = [10, 0, 0]
    runTicks(state, port, 5)
    expect(state.status).toBe('extracted')
    expect(state.result?.success).toBe(true)
    expect(state.result?.lost).toEqual([])
    expect(state.result!.carriedOut.length).toBeGreaterThan(0)

    // 结算写入档案
    const profile = createDefaultProfile()
    profile.loadout = createLoadout() // 模拟已带入战局的清空
    const settled = applyRaidToProfile(profile, state)
    expect(settled.profile.stats.extractions).toBe(1)
    expect(settled.profile.loadout.primary).not.toBeNull()
  })

  it('扣扳机消耗弹药、换弹消耗备弹且弹药类型匹配口径', () => {
    const lo = createDefaultProfile().loadout
    const state = createRaidState({ ...baseSetup(lo), botSpawns: [] })
    const port = makeMockPort()( () => state )
    const beforeLoaded = state.player.loadout.primary!.ammoLoaded!
    runTicks(state, port, 0.2, [{ type: 'trigger', held: true, ads: false }])
    // MP5 全自动 800rpm，0.2 秒约 2~3 发
    const afterLoaded = state.player.loadout.primary!.ammoLoaded!
    expect(afterLoaded).toBeLessThan(beforeLoaded)
    stepRaid(state, 0.05, [{ type: 'trigger', held: false, ads: false }], port)

    const pocketAmmoBefore = state.player.loadout.pockets.items
      .filter((i) => i.itemId === 'ammo_9_fmj')
      .reduce((s, i) => s + i.count, 0)
    stepRaid(state, 0.05, [{ type: 'reload' }], port)
    expect(state.player.reloadTimerSec).toBeGreaterThan(0)
    runTicks(state, port, 2.5)
    expect(state.player.loadout.primary!.ammoLoaded).toBe(30)
    const pocketAmmoAfter = state.player.loadout.pockets.items
      .filter((i) => i.itemId === 'ammo_9_fmj')
      .reduce((s, i) => s + i.count, 0)
    expect(pocketAmmoAfter).toBe(pocketAmmoBefore - (30 - afterLoaded))
  })
})

function runTicksCollect(state: RaidState, port: RaidWorldPort, seconds: number, firstCmds: Parameters<typeof stepRaid>[2], pinBotPos?: [number, number, number]) {
  const dt = 0.05
  const all = []
  const steps = Math.round(seconds / dt)
  for (let i = 0; i < steps && state.status === 'active'; i++) {
    if (pinBotPos && state.bots[0]) state.bots[0]!.position = [...pinBotPos]
    const evs = stepRaid(state, dt, i === 0 ? firstCmds : [], port)
    all.push(...evs)
  }
  return all
}

describe('阵亡结算、安全箱与条件撤离/门禁/电闸', () => {
  it('阵亡只带回安全箱物品，装备和背包物品进入 lost 并结算丢失', () => {
    let lo = createLoadout()
    lo.primary = { uid: 'p-gun', itemId: 'wpn_m4a1', x: 0, y: 0, rotated: false, count: 1, ammoLoaded: 30, ammoItemId: 'ammo_556_fmj' }
    lo.bag = makeGrid(4, 4)
    lo.bag = autoAdd(lo.bag, { itemId: 'val_gpu' }, 'loot-gpu').grid
    lo.secure = autoAdd(lo.secure, { itemId: 'val_gold_watch' }, 'sec-w').grid
    lo.secure = autoAdd(lo.secure, { itemId: 'key_customs' }, 'sec-k').grid

    const state = createRaidState({ ...baseSetup(lo), botSpawns: [] })
    const port = makeMockPort()( () => state )
    state.player.position = [0, 0, 0]

    // 模拟外部致命伤害走子弹管线：让一个贴脸 AI 打死玩家
    const raider = createRaidState({
      ...baseSetup(lo),
      botSpawns: [{ position: [0, 0, -3], elite: true }],
    }).bots[0]!
    raider.position = [0, 0, -3]
    raider.ai!.mode = 'engage'
    raider.ai!.targetId = 'player'
    raider.ai!.reactionTimer = 0
    raider.health.parts.thorax.hp = 85
    // 直接以敌方 shooter 身份循环调用 tryFireWeapon 直至击杀（高精度 M4 + M855A1）
    raider.loadout.primary = { uid: 'e-m4', itemId: 'wpn_m4a1', x: 0, y: 0, rotated: false, count: 1, ammoLoaded: 30, ammoItemId: 'ammo_556_a1' }
    raider.loadout.pockets = autoAdd(raider.loadout.pockets, { itemId: 'ammo_556_a1', count: 60 }, 'e-am').grid
    state.bots.push(raider)
    // 用 mock 锁定玩家为命中对象以确保测试只验证死亡结算语义
    const killPort: RaidWorldPort = {
      ...port,
      hasLineOfSight: () => true,
      castShot: (shot) => ({
        point: [0, 1.62, -0.2],
        distance: 3,
        targetId: 'player',
        hitPart: 'head',
      }),
    }
    runTicks(state, killPort, 40)
    expect(state.status).toBe('dead')
    expect(state.result?.success).toBe(false)
    expect(state.result?.carriedOut.sort()).toEqual(['key_customs', 'val_gold_watch'].sort())
    expect(state.result?.lost).toContain('wpn_m4a1')
    expect(state.result?.lost).toContain('val_gpu')

    const profile = createDefaultProfile()
    const settled = applyRaidToProfile(profile, state)
    expect(settled.profile.loadout.primary).toBeNull()
    expect(settled.profile.loadout.bag.items.length).toBe(0)
    expect(settled.profile.loadout.secure.items.map((i) => i.itemId).sort()).toEqual(['key_customs', 'val_gold_watch'].sort())
  })

  it('电闸开启地下撤离点、门卡需携带且在安全箱中也生效、交互距离校验', () => {
    const lo = createLoadout()
    lo.secure = autoAdd(lo.secure, { itemId: 'key_customs' }, 'k').grid
    const state = createRaidState({ ...baseSetup(lo), botSpawns: [] })
    const port = makeMockPort()( () => state )

    // 离电闸太远 -> 失败
    state.player.position = [30, 0, 30]
    stepRaid(state, 0.05, [{ type: 'activateSwitch', switchId: 'sw-1' }], port)
    expect(state.switches[0]!.activated).toBe(false)
    expect(state.extractions[1]!.active).toBe(false)

    // 走近合闸 -> 撤离点开启
    state.player.position = [-5, 0, -4]
    stepRaid(state, 0.05, [{ type: 'activateSwitch', switchId: 'sw-1' }], port)
    expect(state.switches[0]!.activated).toBe(true)
    expect(state.extractions[1]!.active).toBe(true)

    // 走近门禁刷卡（卡在安全箱里也算携带）-> 门禁解锁
    state.player.position = [0, 0, -9]
    stepRaid(state, 0.05, [{ type: 'unlockDoor', doorId: 'door_customs_red' }], port)
    expect(state.doors[0]!.unlocked).toBe(true)

    // 断电重推状态：step 中根据开关状态推导 active
    runTicks(state, port, 0.2)
    expect(state.extractions[1]!.active).toBe(true)
  })

  it('墙体能阻挡子弹与视线', () => {
    const testLo = createDefaultProfile().loadout
    testLo.primary = { uid: 'm4-test', itemId: 'wpn_m4a1', x: 0, y: 0, rotated: false, count: 1, ammoLoaded: 30, ammoItemId: 'ammo_556_a1' }
    testLo.pockets = autoAdd(testLo.pockets, { itemId: 'ammo_556_a1', count: 60 }, 'm4-am').grid
    testLo.bag = makeGrid(5, 4)
    const state = createRaidState({
      ...baseSetup(testLo),
      botSpawns: [{ position: [0, 0, -8] }],
    })
    const port = makeMockPort({ walls: [{ min: [-5, 0, -5], max: [5, 4, -4.5] }] })( () => state )
    // 前方有墙：玩家子弹打在墙上，bot 不掉血
    runTicks(state, port, 1.0, [
      { type: 'look', yaw: 0, pitch: 0 },
      { type: 'trigger', held: true, ads: true },
    ])
    expect(state.bots[0]!.health.parts.thorax.hp).toBe(85)
    expect(port.hasLineOfSight([0, 1.62, 0], [0, 1.2, -8])).toBe(false)
  })
})

describe('档案、交易、仓库整理与 SaveSnapshot', () => {
  it('商人买卖、装备与一键配装、存入仓库守恒物品', () => {
    let p = createDefaultProfile()
    const money0 = p.money
    const buy = buyFromTrader(p, 'wpn_m4a1', 1)
    expect(buy.ok).toBe(true)
    expect(buy.profile.money).toBe(money0 - buyUnit('wpn_m4a1'))
    p = buy.profile
    p = equipFromStash(p, p.stash.items.find((i) => i.itemId === 'wpn_m4a1')!.uid, 'primary').profile
    expect(p.loadout.primary?.itemId).toBe('wpn_m4a1') // 旧枪回仓库

    const kitted = autoKitFromStash(p).profile
    expect(kitted.loadout.primary).not.toBeNull()
    expect(kitted.loadout.armor).not.toBeNull()

    // 卖一件仓库物品拿钱
    const sellUid = p.stash.items[0]!.uid
    const sold = sellStashItem(kitted, sellUid)
    if (sold.ok) expect(sold.profile.money).toBeGreaterThan(kitted.money)

    const stowed = stowLoadoutToStash(kitted)
    expect(stowed.movedCount).toBeGreaterThan(0)
    expect(dist3([0, 0, 0], [0, 0, 0])).toBe(0)
  })

  function buyUnit(id: string): number {
    return (id === 'wpn_m4a1' ? 52000 : 0)
  }

  it('SaveSnapshot 往返一致，损坏数据清洗不崩溃且拒绝旧版/负数资金', () => {
    const p = createDefaultProfile()
    const snap = profileToSnapshot(p, 'save-seed', 'raid-9')
    const parsed = snapshotToProfile(JSON.parse(JSON.stringify(snap)))
    expect(parsed).not.toBeNull()
    expect(parsed!.money).toBe(p.money)
    expect(parsed!.stash.items.length).toBe(p.stash.items.length)
    expect(parsed!.loadout.primary?.itemId).toBe(p.loadout.primary?.itemId)

    // 篡改版本或资金
    expect(snapshotToProfile({ ...snap, version: 99 })).toBeNull()
    const badMoney = JSON.parse(JSON.stringify(snap))
    badMoney.data.money = -50
    expect(snapshotToProfile(badMoney)!.money).toBe(0)
    badMoney.data.money = 'abc'
    expect(snapshotToProfile(badMoney)).toBeNull()

    // 注入非法物品与重叠位置 -> 被安全清洗
    const tampered = JSON.parse(JSON.stringify(snap))
    tampered.data.stash.items.push({ uid: 'hack1', itemId: 'not_exist_item', x: 0, y: 0, rotated: false, count: 99 })
    tampered.data.stash.items.push({ uid: 'hack2', itemId: 'wpn_mosin', x: 0, y: 0, rotated: false, count: 1 }) // 与已有重叠
    const cleaned = snapshotToProfile(tampered)!
    expect(cleaned.stash.items.some((i) => i.itemId === 'not_exist_item')).toBe(false)
    expect(cleaned.stash.items.filter((i) => i.uid === 'hack2')).toHaveLength(0)
  })
})

describe('容器长搜/快搜、声纹半径与上锁容器', () => {
  const makeSetup = (extra: Partial<RaidSetup> = {}): RaidSetup => ({
    raidId: 'r-search',
    seed: 'search-seed',
    playerSpawn: [0, 0, 0],
    playerLoadout: createLoadout(),
    durationSec: 600,
    containerSpawns: [{ sourceId: 'big-safe-1', archetypeId: 'safe_large', position: [1.2, 0, -1] }],
    extractions: [{ id: 'ex-1', name: '撤离点', position: [50, 0, 50], radius: 5, requiredSec: 5, condition: { type: 'always' } }],
    botSpawns: [],
    ...extra,
  })

  it('大保险需完成长搜才触发 searchFinished；完成后再次开启立即返回', () => {
    const state = createRaidState(makeSetup())
    const port = makeMockPort()(() => state)
    const ev1 = stepRaid(state, 0.01, [{ type: 'startSearch', sourceId: 'big-safe-1' }], port)
    expect(ev1.some((e) => e.type === 'searchStarted')).toBe(true)
    expect(state.searchTask).not.toBeNull()

    // 跑 4 秒（不足 8 秒长搜）
    for (let i = 0; i < 240; i++) stepRaid(state, 1 / 60, [], port)
    expect(state.containers[0]!.searchDone).toBeFalsy()
    expect(state.searchTask!.remainingSec).toBeGreaterThan(0)

    // 再跑 5 秒 -> 完成
    const all: string[] = []
    for (let i = 0; i < 300; i++) all.push(...stepRaid(state, 1 / 60, [], port).map((e) => e.type))
    expect(all).toContain('searchFinished')
    expect(state.containers[0]!.searchDone).toBe(true)
    expect(state.searchTask).toBeNull()

    const again = stepRaid(state, 0.01, [{ type: 'startSearch', sourceId: 'big-safe-1' }], port)
    expect(again.some((e) => e.type === 'searchFinished')).toBe(true)
  })

  it('海运集装箱慢搜期间持续发出 28m 声纹，移动过远会中断', () => {
    const state = createRaidState(makeSetup({ containerSpawns: [{ sourceId: 'sea-1', archetypeId: 'sea_container_loot', position: [2, 0, 0] }] }))
    const port = makeMockPort()(() => state)
    const startEvs = stepRaid(state, 0.01, [{ type: 'startSearch', sourceId: 'sea-1' }], port)
    let noiseEvents = startEvs.filter((e) => e.type === 'searchNoise').length
    for (let i = 0; i < 215; i++) {
      noiseEvents += stepRaid(state, 1 / 60, [], port).filter((e) => e.type === 'searchNoise').length
    }
    expect(noiseEvents).toBeGreaterThanOrEqual(2)
    const noiseShots = state.recentShots.filter((s) => s.shooterId === 'player')
    expect(noiseShots.some((s) => s.radius === 28)).toBe(true)

    // 玩家走出 6m 外 -> 中断
    state.player.position = [12, 0, 0]
    const ev = stepRaid(state, 1 / 60, [], port)
    expect(ev.some((e) => e.type === 'searchCancelled')).toBe(true)
    expect(state.searchTask).toBeNull()
  })

  it('声纹半径限制 AI 听觉：小半径不惊动远处 AI，大半径吸引 AI 前来查看', () => {
    const wallOpts = { walls: [{ min: [-10, 0, -14] as Vec3, max: [10, 5, -13] as Vec3 }] }
    const stSmall = createRaidState(makeSetup({ botSpawns: [{ position: [0, 0, -25], elite: false }] }))
    stSmall.recentShots.push({ position: [0, 0, 0], tick: stSmall.tick, shooterId: 'player', faction: 'player', radius: 10 })
    stepRaid(stSmall, 0.2, [], makeMockPort(wallOpts)(() => stSmall))
    expect(stSmall.bots[0]!.ai!.mode).toBe('patrol')

    const stLoud = createRaidState(makeSetup({ botSpawns: [{ position: [0, 0, -25], elite: false }] }))
    stLoud.recentShots.push({ position: [0, 0, 0], tick: stLoud.tick, shooterId: 'player', faction: 'player', radius: 28 })
    stepRaid(stLoud, 0.2, [], makeMockPort(wallOpts)(() => stLoud))
    expect(stLoud.bots[0]!.ai!.mode).toBe('investigate')
  })

  it('默认上锁容器（低温样本柜）需旧权限密钥才能搜刮和拿取', () => {
    const state = createRaidState(makeSetup({ containerSpawns: [{ sourceId: 'cryo-1', archetypeId: 'cryo_sample_cabinet', position: [1.2, 0, 0] }] }))
    const port = makeMockPort()(() => state)
    const deny = stepRaid(state, 0.01, [{ type: 'startSearch', sourceId: 'cryo-1' }], port)
    expect(deny.some((e) => e.type === 'notice')).toBe(true)
    expect(state.searchTask).toBeNull()
    const takeDeny = stepRaid(state, 0.01, [{ type: 'takeAllFromContainer', sourceId: 'cryo-1' }], port)
    expect(takeDeny.some((e) => e.type === 'notice')).toBe(true)

    state.player.loadout.pockets = autoAdd(state.player.loadout.pockets, { itemId: 'key_old_auth' }, 'k1').grid
    const ok = stepRaid(state, 0.01, [{ type: 'startSearch', sourceId: 'cryo-1' }], port)
    expect(ok.some((e) => e.type === 'searchStarted')).toBe(true)
  })
})

describe('新手友好 AI 强度与出生保护', () => {
  it('出生保护期内 AI 不索敌且不受伤害，玩家开火后保护提前解除', () => {
    const lo = createDefaultProfile().loadout
    const state = createRaidState({
      ...baseSetup(lo),
      spawnProtectionSec: 5,
      botSpawns: [{ position: [0, 0, -8], elite: true }],
    })
    const bot = state.bots[0]!
    bot.yaw = 0
    const basePort = makeMockPort()(() => state)
    const forcedHitPort: RaidWorldPort = {
      ...basePort,
      hasLineOfSight: () => true,
      castShot: (shot) => shot.shooter === 'player'
        ? null
        : { point: [0, 1.2, -0.2], distance: 8, targetId: 'player', hitPart: 'thorax' },
    }

    runTicks(state, forcedHitPort, 3)
    expect(bot.ai!.mode).not.toBe('engage')
    expect(bot.ai!.targetId).not.toBe('player')
    expect(state.player.health.parts.thorax.hp).toBe(state.player.health.parts.thorax.maxHp)

    // 玩家开火 -> 出生保护立即结束，随后暴露在 AI 火力下会掉血
    runTicks(state, forcedHitPort, 0.2, [{ type: 'trigger', held: true, ads: false }])
    expect(state.spawnProtectionUntilSec).toBeLessThanOrEqual(state.elapsedSec)
    runTicks(state, forcedHitPort, 15)
    expect(state.player.health.parts.thorax.hp).toBeLessThan(state.player.health.parts.thorax.maxHp)
  })

  it('AI 巡逻视锥朝前而非 360°：背后近距离不瞬锁，正前方可见目标才交战', () => {
    const lo = createDefaultProfile().loadout
    const behind = createRaidState({ ...baseSetup(lo), spawnProtectionSec: 0, botSpawns: [{ position: [0, 0, 0], elite: false }] })
    const b1 = behind.bots[0]!
    b1.yaw = 0
    b1.ai!.goalPos = [0, 0, -20]
    b1.ai!.modeTimer = 10
    behind.player.position = [0, 0, 7] // 正后方 7m
    runTicks(behind, makeMockPort()(() => behind), 1)
    expect(b1.ai!.targetId).not.toBe('player')

    const front = createRaidState({ ...baseSetup(lo), spawnProtectionSec: 0, botSpawns: [{ position: [0, 0, 0], elite: false }] })
    const b2 = front.bots[0]!
    b2.yaw = 0
    front.player.position = [0, 0, -14] // 正前方 14m
    runTicks(front, makeMockPort()(() => front), 0.6)
    expect(b2.ai!.mode).toBe('engage')
    expect(b2.ai!.targetId).toBe('player')
    // 已进入交战但仍有明显出手延迟（不再 0.2s 瞬发秒人）
    expect(b2.ai!.reactionTimer).toBeGreaterThan(0.4)
  })
})
