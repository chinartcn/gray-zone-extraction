import { dist3, nextSeeded, norm3, sub3, type Vec3 } from '@gray-zone/contracts'
import { hasBleeding, totalHpRatio } from '@gray-zone/combat'
import { activeWeaponItem, startMedUse, startReload, tryFireWeapon } from './combatSim.js'
import { findCombatant } from './state.js'
import type { Combatant, RaidEvent, RaidState, RaidWorldPort } from './types.js'

export function eyePos(c: Combatant): Vec3 {
  return [c.position[0], c.position[1] + (c.isPlayer ? 1.62 : 1.56), c.position[2]]
}

function yawTowards(dx: number, dz: number): number {
  return Math.atan2(-dx, -dz)
}

function angleDeltaAbs(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI
  if (diff < -Math.PI) diff += Math.PI * 2
  return Math.abs(diff)
}

function lerpAngle(from: number, to: number, t: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI
  if (diff < -Math.PI) diff += Math.PI * 2
  return from + diff * Math.min(1, t)
}

export function isHostile(observer: Combatant, other: Combatant, state: RaidState): boolean {
  if (observer.id === other.id || !other.health.alive) return false
  if (observer.isPlayer) return !other.isPlayer
  if (other.isPlayer) return true
  if (!observer.ai || !other.ai) return true
  if (observer.lastDamagedById === other.id && state.elapsedSec - observer.lastDamagedAtSec < 20) return true
  return observer.ai.faction !== other.ai.faction
}

export function botMoveSpeed(bot: Combatant): number {
  if (!bot.health.alive || !bot.ai) return 0
  if (bot.reloadTimerSec > 0 || bot.medUse) return 1.5
  if (bot.sprintIntent) return 4.2
  return bot.ai.mode === 'engage' ? 2.3 : 2.6
}

export function stepBotAi(state: RaidState, bot: Combatant, dtSec: number, port: RaidWorldPort, events: RaidEvent[]): void {
  if (!bot.health.alive || !bot.ai || state.status !== 'active') {
    bot.moveIntent = [0, 0, 0]
    bot.speedMps = 0
    return
  }
  const brain = bot.ai
  const elite = brain.faction === 'raider'
  brain.modeTimer -= dtSec
  brain.thinkTimer -= dtSec
  brain.burstCooldown -= dtSec
  brain.strafeTimer -= dtSec
  bot.moveIntent = [0, 0, 0]
  bot.sprintIntent = false

  // 感知与索敌（分帧思考，避免每 tick 做大量射线）
  if (brain.thinkTimer <= 0) {
    brain.thinkTimer = 0.16 + nextSeeded(state) * 0.12
    const candidates: { target: Combatant; score: number; visible: boolean }[] = []
    const eye = eyePos(bot)
    const allTargets: Combatant[] = [state.player, ...state.bots]
    for (const other of allTargets) {
      if (!isHostile(bot, other, state) || state.player.id === other.id && !state.player.health.alive) continue
      // 出生保护期内不锁定玩家；非交战状态下有视锥限制，杜绝 360° 背身瞬锁
      if (other.isPlayer && state.elapsedSec < state.spawnProtectionUntilSec) continue
      const d = dist3(bot.position, other.position)
      const sightRange = brain.mode === 'engage' ? (elite ? 68 : 56) : elite ? 44 : 34
      if (d > sightRange) continue
      const targetYaw = yawTowards(other.position[0] - bot.position[0], other.position[2] - bot.position[2])
      const fovHalf = brain.mode === 'engage' ? Math.PI * 0.46 : Math.PI * 0.34
      const alreadyTracking = other.id === bot.lastDamagedById || other.id === brain.targetId
      if (!alreadyTracking && angleDeltaAbs(bot.yaw, targetYaw) > fovHalf) continue
      const visible = port.hasLineOfSight(eye, [other.position[0], other.position[1] + 1.3, other.position[2]])
      if (!visible) continue
      // 最近开火目标优先；玩家在隐蔽距离外未被惊动时较难发现蹲行玩家
      let score = d
      if (other.id === bot.lastDamagedById) score *= 0.5
      if (other.isPlayer && other.triggerHeld) score *= 0.7
      candidates.push({ target: other, score, visible })
    }
    candidates.sort((a, b) => a.score - b.score)
    const best = candidates[0]?.target
    if (best) {
      if (brain.targetId !== best.id || brain.mode !== 'engage') {
        brain.reactionTimer = elite ? 0.65 + nextSeeded(state) * 0.45 : 1.0 + nextSeeded(state) * 0.7
        brain.burstLeft = 0
        brain.burstCooldown = 0.3
      }
      brain.targetId = best.id
      brain.mode = 'engage'
      brain.modeTimer = 7
      brain.goalPos = [...best.position]
    } else if (brain.mode === 'engage' && brain.modeTimer <= 0) {
      // 丢失目标：前往最后已知位置搜索
      brain.mode = 'investigate'
      brain.targetId = null
      brain.modeTimer = 12
    }

    // 听觉：巡逻时听到附近非本阵营枪声前往查看（不直接锁定目标）
    if (brain.mode === 'patrol') {
      for (let i = state.recentShots.length - 1; i >= 0; i--) {
        const s = state.recentShots[i]!
        if (s.shooterId === bot.id) continue
        const sameFaction = brain.faction === 'scav' ? s.faction === 'scav' : s.faction === 'raider'
        if (sameFaction) continue
        const d = dist3(bot.position, s.position)
        const hearRadius = Math.min(65, s.radius ?? 65)
        if (d < hearRadius && nextSeeded(state) < 0.65) {
          brain.mode = 'investigate'
          brain.goalPos = [s.position[0] + (nextSeeded(state) - 0.5) * 8, s.position[1], s.position[2] + (nextSeeded(state) - 0.5) * 8]
          brain.modeTimer = 14
          break
        }
      }
    }
  }

  const target = brain.targetId ? findCombatant(state, brain.targetId) : undefined

  if (brain.targetId === state.player.id && state.elapsedSec < state.spawnProtectionUntilSec) {
    brain.targetId = null
    brain.mode = 'patrol'
  }

  if (brain.mode === 'engage' && target && target.health.alive && !(target.isPlayer && state.elapsedSec < state.spawnProtectionUntilSec)) {
    const toT = sub3(target.position, bot.position)
    const dx = toT[0]
    const dz = toT[2]
    const distXZ = Math.hypot(dx, dz) || 0.001
    bot.yaw = lerpAngle(bot.yaw, yawTowards(dx, dz), dtSec * (elite ? 4.2 : 2.6))
    const dEye = dist3(eyePos(bot), [target.position[0], target.position[1] + 1.25, target.position[2]])
    const visible = port.hasLineOfSight(eyePos(bot), [target.position[0], target.position[1] + 1.25, target.position[2]])
    // 反应时间只在目标实际可见时流逝，避免隔着墙提前“读秒完成”
    if (visible) brain.reactionTimer -= dtSec

    // 交战横移 / 拉近距离
    if (brain.strafeTimer <= 0) {
      brain.strafeDir = nextSeeded(state) < 0.5 ? -1 : 1
      brain.strafeTimer = 1.3 + nextSeeded(state) * 2
    }
    const fx = dx / distXZ
    const fz = dz / distXZ
    const rightX = -fz
    const rightZ = fx
    const approach = distXZ > 36 ? 0.6 : distXZ < 7 ? -0.6 : 0
    const moveX = rightX * brain.strafeDir * (visible ? 0.75 : 0) + fx * approach
    const moveZ = rightZ * brain.strafeDir * (visible ? 0.75 : 0) + fz * approach
    const ml = Math.hypot(moveX, moveZ)
    if (ml > 0.05 && bot.reloadTimerSec <= 0) bot.moveIntent = [moveX / ml, 0, moveZ / ml]

    void 0

    // 开火决策
    if (bot.reloadTimerSec <= 0 && !bot.medUse && visible && brain.reactionTimer <= 0) {
      if ((activeWeaponItem(bot)?.ammoLoaded ?? 0) <= 0) {
        startReload(bot, events)
      } else if (brain.burstLeft > 0) {
        fireBotShot(state, bot, target, distXZ, dEye, elite, port, events)
        brain.burstLeft -= 1
        if (brain.burstLeft <= 0) brain.burstCooldown = (elite ? 0.85 : 1.15) + nextSeeded(state) * 0.75
      } else if (brain.burstCooldown <= 0) {
        const w = activeWeaponItem(bot)
        const fireMode = w ? getFireMode(w.itemId) : 'semi'
        brain.burstLeft = fireMode === 'auto' ? (elite ? 3 : 2) + Math.floor(nextSeeded(state) * 2) : 1
      }
    }
  } else {
    // 巡逻 / 搜索移动（听到动静后步行前往查看，不再全图冲刺围殴）
    bot.sprintIntent = false
    const toG = sub3(brain.goalPos, bot.position)
    const dXZ = Math.hypot(toG[0], toG[2])
    if (dXZ > 1.6) {
      bot.moveIntent = norm3([toG[0], 0, toG[2]])
      bot.yaw = lerpAngle(bot.yaw, yawTowards(toG[0], toG[2]), dtSec * 5)
    }
    if (dXZ <= 1.6 || brain.modeTimer <= 0) {
      const angle = nextSeeded(state) * Math.PI * 2
      const radius = 6 + nextSeeded(state) * 16
      brain.goalPos = [brain.homePos[0] + Math.cos(angle) * radius, brain.homePos[1], brain.homePos[2] + Math.sin(angle) * radius]
      brain.mode = 'patrol'
      brain.modeTimer = 8 + nextSeeded(state) * 10
      bot.sprintIntent = false
    }
  }

  // 打药自救（全模式生效：止血优先，失血或血量偏低时打急救包）
  const ratio = totalHpRatio(bot.health)
  const bleeding = hasBleeding(bot.health)
  if (!bot.medUse && bot.reloadTimerSec <= 0 && (bleeding || ratio < 0.6) && brain.burstLeft <= 0) {
    const allMeds = [...bot.loadout.pockets.items, ...bot.loadout.bag.items].filter((i) => _getItem(i.itemId).med && i.itemId !== 'med_pain')
    const medItem =
      (ratio < 0.6 ? allMeds.find((i) => i.itemId === 'med_ifak' || i.itemId === 'med_salewa') : undefined) ??
      (bleeding ? allMeds.find((i) => _getItem(i.itemId).med?.stopsBleeding) : undefined) ??
      (ratio < 0.4 ? allMeds[0] : undefined)
    if (medItem) startMedUse(bot, medItem.uid, events)
  }

  // 弹药打空时脱战换弹（非交战也换）
  if (bot.reloadTimerSec <= 0 && (activeWeaponItem(bot)?.ammoLoaded ?? 0) <= 0) {
    startReload(bot, events)
  }
}

function getFireMode(itemId: string): string {
  // 避免循环依赖：通过物品目录拿 fireMode
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return _getItem(itemId).weapon?.fireMode ?? 'semi'
}

import { getItemDef as _getItem } from '@gray-zone/items'

function fireBotShot(state: RaidState, bot: Combatant, target: Combatant, distXZ: number, dEye: number, elite: boolean, port: RaidWorldPort, events: RaidEvent[]): void {
  const w = activeWeaponItem(bot)
  if (!w) return
  const from = eyePos(bot)
  // 瞄准点偏向躯干，偶尔瞄头或腿
  const aimRoll = nextSeeded(state)
  const aimY = target.position[1] + (aimRoll < 0.03 ? 1.64 : aimRoll < 0.72 ? 1.22 : 0.68)
  const dir = sub3([target.position[0], aimY, target.position[2]], from)
  const extraSpread = (elite ? 0.024 : 0.036) + distXZ * 0.00055
  bot.ads = true
  tryFireWeapon(state, bot, { origin: from, direction: dir, extraSpreadRad: extraSpread }, port, events)
  void dEye
}
