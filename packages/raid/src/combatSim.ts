import { nextSeeded, norm3, type DamageEvent, type ItemId, type Shot, type Vec3 } from '@gray-zone/contracts'
import {
  applySpreadDirection,
  applyMed,
  applyBulletToHealth,
  effectiveSpreadRad,
  isPainRelieved,
  type ArmorInstanceState,
  type BodyPartId,
  normalizeHitPart,
} from '@gray-zone/combat'
import { autoAdd, expandItemIds, type GridContainer, type GridItem, type Loadout, type NewItemSpec } from '@gray-zone/inventory'
import { ammoForCalibre, getItemDef } from '@gray-zone/items'
import { getLootArchetype } from '@gray-zone/loot'
import type { Combatant, LootContainerInstance, RaidEvent, RaidState, RaidWorldPort } from './types.js'

export function effectiveWeaponSlot(c: Combatant): 'primary' | 'secondary' {
  const preferred = c.activeSlot
  if (c.loadout[preferred]) return preferred
  return preferred === 'primary' ? 'secondary' : 'primary'
}

export function activeWeaponItem(c: Combatant): GridItem | null {
  return c.loadout[effectiveWeaponSlot(c)]
}

export function armorSpeedPenalty(c: Combatant): number {
  let p = 0
  if (c.loadout.armor) p += getItemDef(c.loadout.armor.itemId).protection?.speedPenalty ?? 0
  if (c.loadout.helmet) p += getItemDef(c.loadout.helmet.itemId).protection?.speedPenalty ?? 0
  return p
}

function protectionForPart(c: Combatant, part: BodyPartId): ArmorInstanceState | null {
  const item = part === 'head' ? c.loadout.helmet : part === 'thorax' || part === 'stomach' ? c.loadout.armor : null
  if (!item) return null
  const spec = getItemDef(item.itemId).protection
  if (!spec || !spec.covers.includes(part)) return null
  const dur = item.durability ?? spec.maxDurability
  if (dur <= 0) return null
  return { armorClass: spec.armorClass, durability: dur, maxDurability: spec.maxDurability }
}

function writeBackDurability(c: Combatant, part: BodyPartId, durability: number): void {
  const item = part === 'head' ? c.loadout.helmet : part === 'thorax' || part === 'stomach' ? c.loadout.armor : null
  if (!item) return
  const updated = { ...item, durability }
  if (part === 'head') c.loadout = { ...c.loadout, helmet: updated }
  else c.loadout = { ...c.loadout, armor: updated }
}

function updateWeaponInSlot(c: Combatant, slot: 'primary' | 'secondary', updater: (w: GridItem) => GridItem): void {
  c.loadout = { ...c.loadout, [slot]: c.loadout[slot] ? updater(c.loadout[slot]!) : null }
}

/** 换弹时按指定弹药类型优先、次高穿深弹兜底的策略抽取备弹 */
export function drawAmmoForWeapon(lo: Loadout, calibre: string, preferId: ItemId | undefined, needed: number): { loadout: Loadout; drawn: number; ammoItemId: ItemId | null } {
  const candidates = ammoForCalibre(calibre)
    .map((d) => d.id)
    .sort((a, b) => {
      if (a === preferId) return -1
      if (b === preferId) return 1
      return (getItemDef(b).ammo?.penetration ?? 0) - (getItemDef(a).ammo?.penetration ?? 0)
    })

  let cur: Loadout = { ...lo, pockets: cloneGrid(lo.pockets), bag: cloneGrid(lo.bag), secure: cloneGrid(lo.secure) }
  let drawn = 0
  let usedAmmoId: ItemId | null = null

  for (const ammoId of candidates) {
    if (drawn >= needed) break
    for (const key of ['pockets', 'bag', 'secure'] as const) {
      if (drawn >= needed) break
      const nextItems: GridItem[] = []
      for (const it of cur[key].items) {
        if (drawn < needed && it.itemId === ammoId) {
          const take = Math.min(it.count, needed - drawn)
          drawn += take
          usedAmmoId = ammoId
          if (it.count - take > 0) nextItems.push({ ...it, count: it.count - take })
        } else {
          nextItems.push(it)
        }
      }
      cur[key] = { ...cur[key], items: nextItems }
    }
  }
  return { loadout: cur, drawn, ammoItemId: usedAmmoId }
}

function cloneGrid(g: GridContainer): GridContainer {
  return { ...g, items: g.items.map((i) => ({ ...i })) }
}

export function startReload(c: Combatant, events: RaidEvent[]): boolean {
  const weapon = activeWeaponItem(c)
  if (!weapon || c.reloadTimerSec > 0 || !c.health.alive) return false
  const wDef = getItemDef(weapon.itemId).weapon
  if (!wDef) return false
  const cur = weapon.ammoLoaded ?? 0
  if (cur >= wDef.magazine) {
    if (c.isPlayer) events.push({ type: 'notice', text: '弹匣已满' })
    return false
  }
  // 确认备弹存在
  const hasAmmo = [...c.loadout.pockets.items, ...c.loadout.bag.items, ...c.loadout.secure.items].some(
    (it) => getItemDef(it.itemId).ammo?.calibre === wDef.calibre && it.count > 0,
  )
  if (!hasAmmo) {
    if (c.isPlayer) events.push({ type: 'notice', text: '没有该口径的备弹了！' })
    return false
  }
  const duration = wDef.fireMode === 'bolt' ? 2.9 : wDef.magazine <= 20 ? 1.9 : 2.3
  c.reloadTotalSec = duration
  c.reloadTimerSec = duration
  c.medUse = null
  events.push({ type: 'reloadStart', combatantId: c.id, durationSec: duration })
  return true
}

export function tickReload(state: RaidState, c: Combatant, dtSec: number, events: RaidEvent[]): void {
  if (c.reloadTimerSec <= 0) return
  c.reloadTimerSec -= dtSec
  if (c.reloadTimerSec > 0) return
  c.reloadTimerSec = 0
  const slot = effectiveWeaponSlot(c)
  const weapon = c.loadout[slot]
  if (!weapon) return
  const wDef = getItemDef(weapon.itemId).weapon
  if (!wDef) return
  const needed = wDef.magazine - (weapon.ammoLoaded ?? 0)
  const res = drawAmmoForWeapon(c.loadout, wDef.calibre, weapon.ammoItemId, needed)
  c.loadout = res.loadout
  updateWeaponInSlot(c, slot, (w) => ({ ...w, ammoLoaded: (w.ammoLoaded ?? 0) + res.drawn, ammoItemId: res.ammoItemId ?? w.ammoItemId }))
  events.push({ type: 'reloadFinish', combatantId: c.id, loaded: (weapon.ammoLoaded ?? 0) + res.drawn })
  void state
}

export function startMedUse(c: Combatant, itemUid: string, events: RaidEvent[]): boolean {
  if (!c.health.alive || c.medUse) return false
  for (const key of ['pockets', 'bag', 'secure'] as const) {
    const it = c.loadout[key].items.find((i) => i.uid === itemUid)
    if (it) {
      const med = getItemDef(it.itemId).med
      if (!med) return false
      c.reloadTimerSec = 0
      c.medUse = { itemUid, itemId: it.itemId, remainingSec: med.useTimeSec, totalSec: med.useTimeSec }
      events.push({ type: 'medStart', combatantId: c.id, itemId: it.itemId, durationSec: med.useTimeSec })
      return true
    }
  }
  return false
}

function removeOneCount(lo: Loadout, itemUid: string): Loadout {
  const copyGrid = (g: GridContainer): GridContainer => ({
    ...g,
    items: g.items
      .map((it) => (it.uid === itemUid ? { ...it, count: it.count - 1 } : it))
      .filter((it) => it.count > 0),
  })
  return { ...lo, pockets: copyGrid(lo.pockets), bag: copyGrid(lo.bag), secure: copyGrid(lo.secure) }
}

export function tickMedUse(state: RaidState, c: Combatant, dtSec: number, events: RaidEvent[]): void {
  if (!c.medUse) return
  if (!c.health.alive) {
    c.medUse = null
    return
  }
  c.medUse.remainingSec -= dtSec
  if (c.medUse.remainingSec > 0) return
  const { itemUid, itemId } = c.medUse
  c.medUse = null
  const med = getItemDef(itemId).med
  if (med) {
    const r = applyMed(c.health, med, state.elapsedSec)
    c.health = r.health
    c.loadout = removeOneFromGridList(c.loadout, itemUid)
    events.push({ type: 'medFinish', combatantId: c.id, message: r.message })
  }
}

function removeOneFromGridList(lo: Loadout, uid: string): Loadout {
  const rm = (g: GridContainer): GridContainer => {
    const idx = g.items.findIndex((i) => i.uid === uid)
    if (idx < 0) return g
    return {
      ...g,
      items: g.items
        .map((it, i) => (i === idx ? { ...it, count: it.count - 1 } : it))
        .filter((it) => it.count > 0),
    }
  }
  return { ...lo, pockets: rm(lo.pockets), bag: rm(lo.bag), secure: rm(lo.secure) }
}

export function ammoSpecForWeapon(weapon: GridItem): NonNullable<ReturnType<typeof getItemDef>['ammo']> {
  const wDef = getItemDef(weapon.itemId).weapon!
  if (weapon.ammoItemId) {
    const a = getItemDef(weapon.ammoItemId).ammo
    if (a && a.calibre === wDef.calibre) return a
  }
  return ammoForCalibre(wDef.calibre)[0]!.ammo!
}

export interface FireParams {
  origin: Vec3
  direction: Vec3
  extraSpreadRad?: number
}

export function tryFireWeapon(state: RaidState, c: Combatant, params: FireParams, port: RaidWorldPort, events: RaidEvent[]): boolean {
  if (!c.health.alive || state.status !== 'active') return false
  if (state.elapsedSec + 1e-6 < c.nextFireAtSec) return false
  if (c.reloadTimerSec > 0) return false

  const slot = effectiveWeaponSlot(c)
  const weapon = c.loadout[slot]
  if (!weapon) return false
  const wDef = getItemDef(weapon.itemId).weapon!

  if ((weapon.ammoLoaded ?? 0) <= 0) {
    startReload(c, events)
    return false
  }

  // 半自动/栓动：每次扣扳机只打一发（semiLatched 在扳机松开时复位）
  if (wDef.fireMode !== 'auto' && c.semiLatched) return false
  c.semiLatched = true
  if (wDef.fireMode === 'bolt' || wDef.fireMode === 'semi') {
    // 栓动在间隔后允许，semiLatched 在扳机松开后解除
  }

  if (c.medUse) {
    c.medUse = null // 开火打断治疗
    if (c.isPlayer) events.push({ type: 'notice', text: '开火打断了治疗' })
  }

  const armBlackCount = (c.health.parts.leftArm.hp <= 0 ? 1 : 0) + (c.health.parts.rightArm.hp <= 0 ? 1 : 0)
  const armPenalty = isPainRelieved(c.health, state.elapsedSec) ? armBlackCount * 0.2 : armBlackCount * 0.5
  const spread = effectiveSpreadRad(wDef, {
    ads: c.ads,
    speedMps: c.speedMps,
    crouch: false,
    heat: c.recoilHeat,
    armPenalty,
  }) + (params.extraSpreadRad ?? 0)
  const dir = norm3(params.direction)
  const spreadDir = applySpreadDirection(dir, spread, nextSeeded(state), nextSeeded(state))
  c.shotCounter += 1
  c.recoilHeat = Math.min(1, c.recoilHeat + 0.17)
  c.nextFireAtSec = state.elapsedSec + (60 / Math.max(30, wDef.rpm)) * (wDef.fireMode === 'bolt' ? 1.15 : 1)

  updateWeaponInSlot(c, slot, (w) => ({ ...w, ammoLoaded: Math.max(0, (w.ammoLoaded ?? 0) - 1) }))
  // 玩家主动开火会提前结束出生保护，防止带着无敌刷 AI
  if (c.isPlayer && state.spawnProtectionUntilSec > state.elapsedSec) {
    state.spawnProtectionUntilSec = state.elapsedSec
    events.push({ type: 'notice', text: '已开火，出生保护提前结束' })
  }

  const shot: Shot = {
    id: `${c.id}-t${state.tick}-s${c.shotCounter}`,
    shooter: c.id,
    origin: [...params.origin],
    direction: spreadDir,
    energy: wDef.damage,
    calibre: wDef.calibre,
    tick: state.tick,
  }

  const ammo = ammoSpecForWeapon(weapon)
  state.recentShots.push({ position: [...params.origin], tick: state.tick, shooterId: c.id, faction: c.ai?.faction ?? 'player' })
  if (c.isPlayer) state.stats.shotsFired += 1
  events.push({ type: 'shot', shot, weaponId: weapon.itemId, shooterId: c.id })

  const hit = port.castShot(shot, 350, c.id)
  if (!hit) return true
  events.push({ type: 'bulletImpact', point: hit.point, distance: hit.distance, targetId: hit.targetId })
  if (!hit.targetId) return true

  const target = state.player.id === hit.targetId ? state.player : state.bots.find((b) => b.id === hit.targetId)
  if (!target || !target.health.alive || target.id === c.id) return true
  // 出生保护兜底：即便 AI 已有弹道在飞，保护期内也不会对玩家造成伤害
  if (target.isPlayer && !c.isPlayer && state.elapsedSec < state.spawnProtectionUntilSec) return true

  const part = normalizeHitPart(hit.hitPart)
  const prot = protectionForPart(target, part)
  const dmgEvent: DamageEvent = { target: target.id, amount: wDef.damage, hitPart: part, source: shot.id }
  const applied = applyBulletToHealth(target.health, {
    event: dmgEvent,
    ammo,
    protection: prot,
    distance: hit.distance,
    roll: nextSeeded(state),
  })
  target.health = applied.health
  if (prot) writeBackDurability(target, part, applied.result.remainingDurability)
  target.lastDamagedById = c.id
  target.lastDamagedAtSec = state.elapsedSec

  if (c.isPlayer) state.stats.damageDealt += applied.result.partDamage

  events.push({
    type: 'damaged',
    targetId: target.id,
    sourceId: c.id,
    hitPart: part,
    damage: applied.result.partDamage,
    penetrated: applied.result.penetrated,
    healthAfter: target.health,
  })
  if (target.isPlayer) {
    events.push({ type: 'playerDamagedDirection', from: [...c.position], amount: applied.result.partDamage })
  }

  // AI 受击反击/警觉
  if (target.ai && target.health.alive) {
    target.ai.mode = 'engage'
    target.ai.targetId = c.id
    if (target.ai.reactionTimer <= 0) target.ai.reactionTimer = 0.65
  }

  if (!target.health.alive) {
    handleDeath(state, target, c.id, c.name, part, weapon.itemId, events)
  }
  return true
}

export function handleDeath(
  state: RaidState,
  victim: Combatant,
  killerId: string,
  killerName: string,
  hitPart: string,
  weaponId: ItemId,
  events: RaidEvent[],
): void {
  // 防止重复生成尸体
  if (state.containers.some((c) => c.corpseOfId === victim.id)) {
    if (victim.isPlayer && state.status === 'active') finishRaid(state, 'dead', events)
    return
  }
  victim.health = { ...victim.health, alive: false, deathCause: victim.health.deathCause ?? hitPart }
  victim.triggerHeld = false
  victim.moveIntent = [0, 0, 0]
  victim.reloadTimerSec = 0
  victim.medUse = null

  // 生成遗体战利品容器：把死者的武器、防具和随身物品全部装进去
  const arch = getLootArchetype('corpse_scav')
  let grid: GridContainer = { width: arch.gridWidth, height: arch.gridHeight, items: [] }
  const lo = victim.loadout
  const toInsert: { spec: NewItemSpec; origCount: number }[] = []
  for (const key of ['primary', 'secondary', 'armor', 'helmet', 'backpack'] as const) {
    const it = lo[key]
    if (it) toInsert.push({ spec: { itemId: it.itemId, count: 1, durability: it.durability, ammoLoaded: it.ammoLoaded, ammoItemId: it.ammoItemId }, origCount: 1 })
  }
  for (const it of [...lo.bag.items, ...lo.pockets.items]) {
    toInsert.push({ spec: { itemId: it.itemId, count: it.count }, origCount: it.count })
  }
  let seq = 0
  for (const { spec } of toInsert) {
    const res = autoAdd(grid, spec, `corpse-u${seq++}`)
    grid = res.grid
  }

  const corpseId = `corpse-${victim.id}-${state.nextContainerSeq++}`
  const corpse: LootContainerInstance = {
    sourceId: corpseId,
    archetypeId: 'corpse_scav',
    position: [victim.position[0], victim.position[1], victim.position[2]],
    rotY: victim.yaw,
    grid,
    searched: false,
    searchDone: false,
    corpseOfId: victim.id,
  }
  state.containers.push(corpse)

  state.killFeed.push({ tick: state.tick, killerName, victimName: victim.name, weaponItemId: weaponId, hitPart })
  if (state.killFeed.length > 8) state.killFeed.shift()
  if (killerId === state.player.id) state.stats.kills += 1
  events.push({ type: 'killed', killerId, victimId: victim.id, victimName: victim.name, killerName, hitPart, weaponId })

  if (victim.isPlayer && state.status === 'active') {
    finishRaid(state, 'dead', events)
  }
}

export function finishRaid(state: RaidState, status: 'extracted' | 'dead' | 'mia', events: RaidEvent[]): void {
  if (state.status !== 'active') return
  state.status = status
  const lo = state.player.loadout
  const secureIds = expandItemIds(lo.secure.items.map((i) => ({ itemId: i.itemId, count: i.count })))
  let carriedOut: ItemId[]
  let lost: ItemId[]
  if (status === 'extracted') {
    const equipped: ItemId[] = []
    for (const s of ['primary', 'secondary', 'armor', 'helmet', 'backpack'] as const) {
      if (lo[s]) equipped.push(lo[s]!.itemId)
    }
    carriedOut = [
      ...equipped,
      ...expandItemIds([...lo.pockets.items, ...lo.bag.items, ...lo.secure.items].map((i) => ({ itemId: i.itemId, count: i.count }))),
    ]
    lost = []
  } else {
    const otherEquipped: ItemId[] = []
    for (const s of ['primary', 'secondary', 'armor', 'helmet', 'backpack'] as const) {
      if (lo[s]) otherEquipped.push(lo[s]!.itemId)
    }
    carriedOut = secureIds
    lost = [
      ...otherEquipped,
      ...expandItemIds([...lo.pockets.items, ...lo.bag.items].map((i) => ({ itemId: i.itemId, count: i.count }))),
    ]
  }
  state.result = { raidId: state.raidId, success: status === 'extracted', carriedOut, lost }
  events.push({ type: 'raidEnded', result: state.result, status })
}
