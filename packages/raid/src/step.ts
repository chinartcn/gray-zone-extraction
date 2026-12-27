import { add3, clamp, dist3, scale3, type ItemId, type Vec3 } from '@gray-zone/contracts'
import { staminaDrainPerSec, tickHealth } from '@gray-zone/combat'
import {
  countInLoadout,
  transferItem,
} from '@gray-zone/inventory'
import { getItemDef } from '@gray-zone/items'
import { getLootArchetype } from '@gray-zone/loot'
import { botMoveSpeed, stepBotAi, eyePos } from './ai.js'
import { findCombatant } from './state.js'
import {
  armorSpeedPenalty,
  finishRaid,
  handleDeath,
  startMedUse,
  startReload,
  tickMedUse,
  tickReload,
  tryFireWeapon,
} from './combatSim.js'
import type { Combatant, LootContainerInstance, RaidCommand, RaidEvent, RaidState, RaidWorldPort } from './types.js'

export function directionFromYawPitch(yaw: number, pitch: number): Vec3 {
  const cp = Math.cos(pitch)
  return [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp]
}

export function playerAimOrigin(player: Combatant): Vec3 {
  return eyePos(player)
}

function playerEyeOrigin(p: Combatant): Vec3 {
  return [p.position[0], p.position[1] + 1.62, p.position[2]]
}

function findContainer(state: RaidState, sourceId: string): LootContainerInstance | undefined {
  return state.containers.find((c) => c.sourceId === sourceId)
}

function containerKeyId(c: LootContainerInstance): ItemId | undefined {
  return c.lockedByKeyId ?? getLootArchetype(c.archetypeId).lockedByKeyId
}

function emitSearchNoise(state: RaidState, c: LootContainerInstance, events: RaidEvent[]): void {
  const arch = getLootArchetype(c.archetypeId)
  if (arch.noiseRadius <= 0) return
  state.recentShots.push({
    position: [...c.position],
    tick: state.tick,
    shooterId: state.player.id,
    faction: 'player',
    radius: arch.noiseRadius,
  })
  events.push({ type: 'searchNoise', sourceId: c.sourceId, position: [...c.position], radius: arch.noiseRadius })
}

/** 将战利品容器内的一件物品自动转入玩家背包（bag -> pockets -> secure） */
export function takeContainerItem(state: RaidState, container: LootContainerInstance, itemUid: string, events: RaidEvent[]): number {
  const lo = state.player.loadout
  const keys = ['bag', 'pockets', 'secure'] as const
  const item = container.grid.items.find((i) => i.uid === itemUid)
  if (!item) return 0
  for (const k of keys) {
    const dst = lo[k]
    if (k === 'bag' && (lo.bag.width === 0 || lo.bag.height === 0)) continue
    const res = transferItem(container.grid, dst, itemUid, 'auto', `loot-${k}`)
    if (res.ok) {
      container.grid = res.src
      state.player.loadout = { ...state.player.loadout, [k]: res.dst }
      container.searched = true
      return item.count
    }
  }
  events.push({ type: 'notice', text: '背包已满，放不下该物品' })
  return 0
}

export function stepRaid(state: RaidState, dtSec: number, commands: RaidCommand[], port: RaidWorldPort): RaidEvent[] {
  if (state.status !== 'active') return []
  const events: RaidEvent[] = []
  state.tick += 1
  state.elapsedSec += dtSec

  // 清理 1.2 秒前的枪声记忆
  state.recentShots = state.recentShots.filter((s) => state.tick - s.tick < 24)

  const player = state.player

  // 1. 处理外部命令
  for (const cmd of commands) {
    if (state.status !== 'active') break
    switch (cmd.type) {
      case 'look':
        player.yaw = cmd.yaw
        player.pitch = clamp(cmd.pitch, -1.48, 1.48)
        break
      case 'trigger':
        player.triggerHeld = cmd.held
        player.ads = cmd.ads
        if (!cmd.held) player.semiLatched = false
        break
      case 'reload':
        startReload(player, events)
        break
      case 'switchSlot':
        if (player.loadout[cmd.slot] && cmd.slot !== player.activeSlot) {
          player.activeSlot = cmd.slot
          player.reloadTimerSec = 0
          player.semiLatched = player.triggerHeld
          player.nextFireAtSec = Math.max(player.nextFireAtSec, state.elapsedSec + 0.32)
        }
        break
      case 'useMed':
        startMedUse(player, cmd.itemUid, events)
        break
      case 'cancelUse':
        player.medUse = null
        player.reloadTimerSec = 0
        break
      case 'takeFromContainer': {
        const c = findContainer(state, cmd.sourceId)
        if (!c) break
        const ck = containerKeyId(c)
        if (ck && countInLoadout(player.loadout, ck) === 0) {
          events.push({ type: 'notice', text: `容器已锁死，需要：${getItemDef(ck).name}` })
          break
        }
        const targetGridKeys = ['bag', 'pockets', 'secure'] as const
        // 小物品优先进口袋/安全箱？统一 bag 优先，容量最大化
        void targetGridKeys
        const count = takeContainerItem(state, c, cmd.itemUid, events)
        if (count > 0) {
          events.push({ type: 'lootChanged', sourceId: c.sourceId })
          events.push({ type: 'lootToast', text: `拿取物品 x${count}`, addedCount: count })
        }
        break
      }
      case 'takeAllFromContainer': {
        const c = findContainer(state, cmd.sourceId)
        if (!c) break
        const ck = containerKeyId(c)
        if (ck && countInLoadout(player.loadout, ck) === 0) {
          events.push({ type: 'notice', text: `容器已锁死，需要：${getItemDef(ck).name}` })
          break
        }
        const uids = c.grid.items.map((i) => i.uid)
        let total = 0
        for (const u of uids) total += takeContainerItem(state, c, u, events)
        events.push({ type: 'lootChanged', sourceId: c.sourceId })
        if (total > 0) events.push({ type: 'lootToast', text: `全部拿取：共 ${total} 件/发`, addedCount: total })
        break
      }
      case 'putInContainer': {
        const c = findContainer(state, cmd.sourceId)
        if (!c) break
        for (const key of ['bag', 'pockets', 'secure'] as const) {
          if (c.lockedByKeyId) continue
          const g = state.player.loadout[key]
          if (!g.items.some((i) => i.uid === cmd.itemUid)) continue
          const res = transferItem(g, c.grid, cmd.itemUid, 'auto', 'drop')
          if (res.ok) {
            c.grid = res.dst
            state.player.loadout = { ...state.player.loadout, [key]: res.src }
            events.push({ type: 'lootChanged', sourceId: c.sourceId })
          }
          break
        }
        break
      }
      case 'startSearch': {
        const c = findContainer(state, cmd.sourceId)
        if (!c || !player.health.alive) break
        const arch = getLootArchetype(c.archetypeId)
        if (dist3(player.position, c.position) > arch.interactRange + 0.8) {
          events.push({ type: 'notice', text: '距离容器太远，无法搜刮' })
          break
        }
        const ck = containerKeyId(c)
        if (ck && countInLoadout(player.loadout, ck) === 0) {
          events.push({ type: 'notice', text: `容器已锁死，需要：${getItemDef(ck).name}` })
          break
        }
        if (c.searchDone || arch.searchSec <= 0) {
          c.searchDone = true
          if (state.searchTask?.sourceId === c.sourceId) state.searchTask = null
          events.push({ type: 'searchFinished', sourceId: c.sourceId, name: arch.name })
          break
        }
        state.searchTask = { sourceId: c.sourceId, remainingSec: arch.searchSec, totalSec: arch.searchSec, noiseTimer: 0 }
        events.push({ type: 'searchStarted', sourceId: c.sourceId, durationSec: arch.searchSec, noiseRadius: arch.noiseRadius })
        emitSearchNoise(state, c, events)
        break
      }
      case 'cancelSearch': {
        if (state.searchTask) {
          state.searchTask = null
          events.push({ type: 'searchCancelled', reason: '已取消搜索' })
        }
        break
      }
      case 'unlockDoor': {
        const door = state.doors.find((d) => d.id === cmd.doorId)
        if (!door || door.unlocked) break
        if (dist3(player.position, door.position) > 4.2) {
          events.push({ type: 'notice', text: '距离门禁太远' })
          break
        }
        if (countInLoadout(player.loadout, door.keyItemId) === 0) {
          events.push({ type: 'notice', text: `需要门禁钥匙：${getItemDef(door.keyItemId).name}` })
          break
        }
        door.unlocked = true
        events.push({ type: 'doorUnlocked', doorId: door.id, name: door.name })
        break
      }
      case 'activateSwitch': {
        const sw = state.switches.find((s) => s.id === cmd.switchId)
        if (!sw || sw.activated) break
        if (dist3(player.position, sw.position) > 4.0) {
          events.push({ type: 'notice', text: '距离电闸太远' })
          break
        }
        sw.activated = true
        for (const z of state.extractions) {
          if (z.condition.type === 'switch' && z.condition.switchId === sw.id) z.active = true
        }
        events.push({ type: 'switchActivated', switchId: sw.id, name: sw.name })
        events.push({ type: 'notice', text: `${sw.name} 已合闸：对应撤离点开放！` })
        break
      }
      case 'requestExtractNow': {
        const z = state.extractions.find((e) => e.id === cmd.zoneId)
        if (z && z.active && z.playerInside) z.countdownSec = Math.min(z.countdownSec, dtSec)
        break
      }
    }
  }

  // 2. 角色计时器与生命状态
  const allCombatants: Combatant[] = [player, ...state.bots]
  for (const c of allCombatants) {
    tickReload(state, c, dtSec, events)
    tickMedUse(state, c, dtSec, events)
    c.recoilHeat = Math.max(0, c.recoilHeat - dtSec * 0.85)
    if (c.health.alive) {
      const prevAlive = c.health.alive
      c.health = tickHealth(c.health, dtSec, state.elapsedSec)
      if (prevAlive && !c.health.alive) {
        if (c.isPlayer) finishRaid(state, 'dead', events)
        else {
          const lastAttacker = c.lastDamagedById ? findCombatant(state, c.lastDamagedById) : undefined
          const recent = state.elapsedSec - c.lastDamagedAtSec < 45
          const killerId = recent && lastAttacker ? lastAttacker.id : 'bleed'
          const killerName = recent && lastAttacker ? lastAttacker.name : '失血过多'
          handleDeath(state, c, killerId, killerName, 'bleed', c.loadout.primary?.itemId ?? 'wpn_g17', events)
        }
      }
    }
  }

  // 玩家耐力与装填/治疗期间禁射
  if (player.health.alive) {
    if (player.sprintIntent && player.speedMps > 0.6) {
      player.stamina = Math.max(0, player.stamina - staminaDrainPerSec(loadoutWeightApprox(player), true) * dtSec)
    } else {
      player.stamina = Math.min(100, player.stamina + 15 * dtSec)
    }
    if (player.stamina <= 1) player.sprintIntent = false
  }

  // 2.6 容器搜刮计时与声纹扩散（长搜条机制：搜刮时发出噪音吸引 AI 前来查看）
  if (state.searchTask) {
    const task = state.searchTask
    const c = findContainer(state, task.sourceId)
    const arch = c ? getLootArchetype(c.archetypeId) : undefined
    if (!c || !arch) {
      state.searchTask = null
    } else if (!player.health.alive || state.status !== 'active') {
      state.searchTask = null
    } else if (dist3(player.position, c.position) > arch.interactRange + 0.9) {
      state.searchTask = null
      events.push({ type: 'searchCancelled', reason: '离开容器太远，搜索中断' })
    } else if (player.triggerHeld) {
      state.searchTask = null
      events.push({ type: 'searchCancelled', reason: '开火打断了搜索' })
    } else {
      task.remainingSec = Math.max(0, task.remainingSec - dtSec)
      task.noiseTimer += dtSec
      if (task.noiseTimer >= 1.6) {
        task.noiseTimer = 0
        emitSearchNoise(state, c, events)
      }
      if (task.remainingSec <= 0) {
        c.searchDone = true
        state.searchTask = null
        events.push({ type: 'searchFinished', sourceId: c.sourceId, name: getContainerDisplayName(c) })
      }
    }
  }

  // 3. AI 思考、射击与移动
  for (const bot of state.bots) {
    stepBotAi(state, bot, dtSec, port, events)
    if (bot.health.alive) {
      const len = Math.hypot(bot.moveIntent[0], bot.moveIntent[2])
      if (len > 0.01) {
        const speed = botMoveSpeed(bot)
        const stepVec = scale3([bot.moveIntent[0], 0, bot.moveIntent[2]], (speed * dtSec) / len)
        const targetPos = add3(bot.position, stepVec)
        const resolved = port.moveCharacter ? port.moveCharacter(bot.id, bot.position, targetPos) : targetPos
        bot.speedMps = dist3(resolved, bot.position) / Math.max(dtSec, 1e-4)
        bot.position = resolved
      } else {
        bot.speedMps = 0
      }
    } else {
      bot.speedMps = 0
      bot.moveIntent = [0, 0, 0]
    }
    if (state.status !== 'active') break
  }

  // 4. 玩家开火
  if (state.status === 'active' && player.health.alive && player.triggerHeld) {
    if (!player.semiLatched || getPlayerFireMode(player) === 'auto') {
      const origin = playerEyeOrigin(player)
      tryFireWeapon(state, player, { origin, direction: directionFromYawPitch(player.yaw, player.pitch) }, port, events)
    }
  }

  // 5. 撤离点判定
  if (state.status === 'active') {
    for (const z of state.extractions) {
      const cond = z.condition
      if (cond.type === 'switch') {
        z.active = state.switches.some((s) => s.id === cond.switchId && s.activated)
      }
      const dXZ = Math.hypot(player.position[0] - z.position[0], player.position[2] - z.position[2])
      const inside = z.active && dXZ <= z.radius && Math.abs(player.position[1] - z.position[1]) < 6
      z.playerInside = inside
      if (inside && z.active) {
        z.countdownSec = Math.max(0, z.countdownSec - dtSec)
        events.push({ type: 'extractTick', zoneId: z.id, remainingSec: z.countdownSec })
        if (z.countdownSec <= 0) {
          finishRaid(state, 'extracted', events)
          break
        }
      } else {
        z.countdownSec = z.requiredSec
      }
    }
  }

  // 6. 超时未撤离（MIA）
  if (state.status === 'active' && state.elapsedSec >= state.durationSec) {
    finishRaid(state, 'mia', events)
  }

  return events
}

function loadoutWeightApprox(c: Combatant): number {
  let w = 0
  for (const s of ['primary', 'secondary', 'armor', 'helmet', 'backpack'] as const) {
    if (c.loadout[s]) w += getItemDef(c.loadout[s]!.itemId).weight
  }
  for (const g of [c.loadout.pockets, c.loadout.bag, c.loadout.secure]) {
    for (const it of g.items) w += getItemDef(it.itemId).weight * it.count
  }
  return w
}

function getPlayerFireMode(player: Combatant): string {
  const slot = player.loadout[player.activeSlot] ? player.activeSlot : 'secondary'
  const w = player.loadout[slot]
  return w ? getItemDef(w.itemId).weapon?.fireMode ?? 'semi' : 'semi'
}

export function getContainerDisplayName(c: LootContainerInstance): string {
  if (c.corpseOfId) return '阵亡者遗体'
  return getLootArchetype(c.archetypeId).name
}

export function isNearPosition(a: Vec3, b: Vec3, maxDist: number): boolean {
  return dist3(a, b) <= maxDist
}

export function totalArmorPenalty(c: Combatant): number {
  return armorSpeedPenalty(c)
}
