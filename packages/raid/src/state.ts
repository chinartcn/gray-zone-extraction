import { hashSeed } from '@gray-zone/contracts'
import { createHealth } from '@gray-zone/combat'
import type { Loadout } from '@gray-zone/inventory'
import { generateBotLoadout, generateContainerGrid } from '@gray-zone/loot'
import type { BotSpawnSpec, Combatant, LootContainerInstance, RaidSetup, RaidState } from './types.js'

function cloneLoadout(lo: Loadout): Loadout {
  return JSON.parse(JSON.stringify(lo)) as Loadout
}

function makeBaseCombatant(id: string, name: string, isPlayer: boolean, pos: [number, number, number], yaw: number, loadout: Loadout): Combatant {
  return {
    id,
    name,
    isPlayer,
    position: [...pos],
    yaw,
    pitch: 0,
    health: createHealth(),
    loadout,
    activeSlot: 'primary',
    triggerHeld: false,
    ads: false,
    semiLatched: false,
    nextFireAtSec: 0,
    reloadTimerSec: 0,
    reloadTotalSec: 0,
    medUse: null,
    recoilHeat: 0,
    shotCounter: 0,
    stamina: 100,
    speedMps: 0,
    moveIntent: [0, 0, 0],
    sprintIntent: false,
    ai: null,
    lastDamagedById: null,
    lastDamagedAtSec: -100,
  }
}

export const DEFAULT_SPAWN_PROTECTION_SEC = 18

export function createRaidState(setup: RaidSetup): RaidState {
  const player = makeBaseCombatant('player', '你', true, setup.playerSpawn, setup.playerYaw ?? 0, cloneLoadout(setup.playerLoadout))
  const bots: Combatant[] = setup.botSpawns.map((spec: BotSpawnSpec, i: number) => {
    const elite = spec.elite ?? i % 3 === 0
    const lo = generateBotLoadout(setup.seed, i, elite)
    const bot = makeBaseCombatant(`bot-${i}`, spec.name ?? (elite ? `精锐雇佣兵 ${i + 1}` : `游荡者 ${i + 1}`), false, spec.position, spec.yaw ?? 0, lo)
    const hx = Math.sin(i * 12.9898) * 43758.5453
    const frac = hx - Math.floor(hx)
    const angle = frac * Math.PI * 2
    bot.ai = {
      faction: elite ? 'raider' : 'scav',
      mode: 'patrol',
      targetId: null,
      goalPos: [spec.position[0] + Math.cos(angle) * 6, spec.position[1], spec.position[2] + Math.sin(angle) * 6],
      homePos: [...spec.position],
      thinkTimer: (i % 5) * 0.04,
      modeTimer: 8 + (i % 7),
      reactionTimer: 0,
      burstLeft: 0,
      burstCooldown: 0.5,
      strafeDir: i % 2 === 0 ? 1 : -1,
      strafeTimer: 2,
    }
    return bot
  })

  const containers: LootContainerInstance[] = setup.containerSpawns.map((cs) => ({
    sourceId: cs.sourceId,
    archetypeId: cs.archetypeId,
    position: [...cs.position],
    rotY: cs.rotY ?? 0,
    grid: generateContainerGrid(cs.sourceId, cs.archetypeId, setup.seed),
    searched: false,
    searchDone: false,
    ...(cs.lockedByKeyId ? { lockedByKeyId: cs.lockedByKeyId } : {}),
  }))

  return {
    raidId: setup.raidId,
    seed: setup.seed,
    rngState: hashSeed(setup.seed) | 0,
    tick: 0,
    elapsedSec: 0,
    durationSec: setup.durationSec,
    status: 'active',
    spawnProtectionUntilSec: Math.max(0, setup.spawnProtectionSec ?? DEFAULT_SPAWN_PROTECTION_SEC),
    player,
    bots,
    containers,
    extractions: setup.extractions.map((e) => ({
      id: e.id,
      name: e.name,
      position: [...e.position],
      radius: e.radius,
      requiredSec: e.requiredSec,
      countdownSec: e.requiredSec,
      active: e.condition.type === 'always',
      condition: e.condition,
      playerInside: false,
    })),
    switches: (setup.switches ?? []).map((s) => ({ id: s.id, name: s.name, position: [...s.position], activated: false })),
    doors: (setup.doors ?? []).map((d) => ({ id: d.id, name: d.name, position: [...d.position], unlocked: false, keyItemId: d.keyItemId })),
    searchTask: null,
    recentShots: [],
    killFeed: [],
    stats: { kills: 0, shotsFired: 0, damageDealt: 0 },
    nextContainerSeq: 1,
  }
}

export function findCombatant(state: RaidState, id: string): Combatant | undefined {
  if (state.player.id === id) return state.player
  return state.bots.find((b) => b.id === id)
}
