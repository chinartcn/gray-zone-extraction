import type { ExtractionResult, ItemId, Shot, Vec3 } from '@gray-zone/contracts'
import type { HealthState } from '@gray-zone/combat'
import type { GridContainer, Loadout } from '@gray-zone/inventory'

export type ActiveSlot = 'primary' | 'secondary'

export interface AiBrain {
  faction: 'scav' | 'raider'
  mode: 'patrol' | 'investigate' | 'engage'
  targetId: string | null
  goalPos: Vec3
  homePos: Vec3
  thinkTimer: number
  modeTimer: number
  reactionTimer: number
  burstLeft: number
  burstCooldown: number
  strafeDir: number
  strafeTimer: number
}

export interface Combatant {
  id: string
  name: string
  isPlayer: boolean
  position: Vec3 // 脚底坐标（Y-up）
  yaw: number // 绕 +Y 弧度，0 朝 -Z
  pitch: number // 抬头为正
  health: HealthState
  loadout: Loadout
  activeSlot: ActiveSlot
  triggerHeld: boolean
  ads: boolean
  semiLatched: boolean
  nextFireAtSec: number
  reloadTimerSec: number
  reloadTotalSec: number
  medUse: { itemUid: string; itemId: ItemId; remainingSec: number; totalSec: number } | null
  recoilHeat: number
  shotCounter: number
  stamina: number
  speedMps: number
  /** 本 tick 移动意图（单位方向向量，供外部物理执行或测试环境积分） */
  moveIntent: Vec3
  sprintIntent: boolean
  ai: AiBrain | null
  lastDamagedById: string | null
  lastDamagedAtSec: number
}

export interface LootContainerInstance {
  sourceId: string
  archetypeId: string
  position: Vec3
  rotY: number
  grid: GridContainer
  searched: boolean
  lockedByKeyId?: ItemId
  /** 首次搜刮（长搜/快搜）是否已完成；未完成时需先 startSearch */
  searchDone?: boolean
  /** 死亡掉落的尸体容器归属 combatant id */
  corpseOfId?: string
}

export interface ExtractionZoneState {
  id: string
  name: string
  position: Vec3
  radius: number
  requiredSec: number
  countdownSec: number
  active: boolean
  /** 'always' 始终开放；'switch' 需拉下指定电闸 */
  condition: { type: 'always' } | { type: 'switch'; switchId: string }
  /** 当前玩家是否在圈内 */
  playerInside: boolean
}

export interface PowerSwitchState {
  id: string
  name: string
  position: Vec3
  activated: boolean
}

export interface DoorState {
  id: string
  name: string
  position: Vec3
  unlocked: boolean
  keyItemId: ItemId
}

export interface KillFeedEntry {
  tick: number
  killerName: string
  victimName: string
  weaponItemId: ItemId
  hitPart?: string
}

export interface RaidState {
  raidId: string
  seed: string
  rngState: number
  tick: number
  elapsedSec: number
  durationSec: number
  status: 'active' | 'extracted' | 'dead' | 'mia'
  /** 出生保护截止时间（elapsedSec）；期间 AI 不锁定且不伤害玩家，玩家开火会提前解除 */
  spawnProtectionUntilSec: number
  result?: ExtractionResult
  player: Combatant
  bots: Combatant[]
  containers: LootContainerInstance[]
  extractions: ExtractionZoneState[]
  switches: PowerSwitchState[]
  doors: DoorState[]
  /** 玩家当前正在进行的容器搜刮（null 表示未在搜索） */
  searchTask: { sourceId: string; remainingSec: number; totalSec: number; noiseTimer: number } | null
  recentShots: { position: Vec3; tick: number; shooterId: string; faction: string; radius?: number }[]
  killFeed: KillFeedEntry[]
  stats: { kills: number; shotsFired: number; damageDealt: number }
  nextContainerSeq: number
}

export interface ContainerSpawnSpec {
  sourceId: string
  archetypeId: string
  position: Vec3
  rotY?: number
  lockedByKeyId?: ItemId
}

export interface ExtractionSpec {
  id: string
  name: string
  position: Vec3
  radius: number
  requiredSec: number
  condition: { type: 'always' } | { type: 'switch'; switchId: string }
}

export interface SwitchSpec {
  id: string
  name: string
  position: Vec3
}

export interface DoorSpec {
  id: string
  name: string
  position: Vec3
  keyItemId: ItemId
}

export interface BotSpawnSpec {
  name?: string
  position: Vec3
  yaw?: number
  elite?: boolean
  homeRadius?: number
}

export interface RaidSetup {
  raidId: string
  seed: string
  playerSpawn: Vec3
  playerYaw?: number
  playerLoadout: Loadout
  durationSec: number
  /** 出生保护秒数，默认 18 秒 */
  spawnProtectionSec?: number
  containerSpawns: ContainerSpawnSpec[]
  extractions: ExtractionSpec[]
  switches?: SwitchSpec[]
  doors?: DoorSpec[]
  botSpawns: BotSpawnSpec[]
}

export interface ShotHitResult {
  point: Vec3
  distance: number
  /** 命中的角色 id（未命中角色则为 null） */
  targetId: string | null
  hitPart?: string
}

/** 由外部（Rapier/three 或测试桩）实现的物理世界接口 */
export interface RaidWorldPort {
  /** 从 origin 沿 direction（已归一化）打 maxDist 米射线，返回最近阻挡点/角色命中 */
  castShot(shot: Shot, maxDist: number, ignoreTargetId: string): ShotHitResult | null
  /** 两点间视线是否畅通（忽略角色自身的胶囊，只被静态世界遮挡） */
  hasLineOfSight(fromEye: Vec3, toEye: Vec3): boolean
  /** 可选：执行角色位移碰撞求解并返回落点（未提供时测试环境直接积分） */
  moveCharacter?(id: string, from: Vec3, to: Vec3): Vec3
}

export type RaidCommand =
  | { type: 'look'; yaw: number; pitch: number }
  | { type: 'trigger'; held: boolean; ads: boolean }
  | { type: 'reload' }
  | { type: 'switchSlot'; slot: ActiveSlot }
  | { type: 'useMed'; itemUid: string }
  | { type: 'cancelUse' }
  | { type: 'takeFromContainer'; sourceId: string; itemUid: string }
  | { type: 'takeAllFromContainer'; sourceId: string }
  | { type: 'putInContainer'; sourceId: string; itemUid: string }
  | { type: 'startSearch'; sourceId: string }
  | { type: 'cancelSearch' }
  | { type: 'unlockDoor'; doorId: string }
  | { type: 'activateSwitch'; switchId: string }
  | { type: 'requestExtractNow'; zoneId: string } // 便于调试/自动化验证直接推进倒计时（仍校验在圈内与开启条件）

export type RaidEvent =
  | { type: 'shot'; shot: Shot; weaponId: ItemId; shooterId: string }
  | { type: 'bulletImpact'; point: Vec3; distance: number; targetId: string | null }
  | { type: 'damaged'; targetId: string; sourceId: string; hitPart: string; damage: number; penetrated: boolean; healthAfter: HealthState }
  | { type: 'playerDamagedDirection'; from: Vec3; amount: number }
  | { type: 'killed'; killerId: string; victimId: string; victimName: string; killerName: string; hitPart: string; weaponId: ItemId }
  | { type: 'reloadStart'; combatantId: string; durationSec: number }
  | { type: 'reloadFinish'; combatantId: string; loaded: number }
  | { type: 'medStart'; combatantId: string; itemId: ItemId; durationSec: number }
  | { type: 'medFinish'; combatantId: string; message: string }
  | { type: 'lootChanged'; sourceId: string }
  | { type: 'searchStarted'; sourceId: string; durationSec: number; noiseRadius: number }
  | { type: 'searchFinished'; sourceId: string; name: string }
  | { type: 'searchCancelled'; reason: string }
  | { type: 'searchNoise'; sourceId: string; position: Vec3; radius: number }
  | { type: 'lootToast'; text: string; addedCount: number }
  | { type: 'doorUnlocked'; doorId: string; name: string }
  | { type: 'switchActivated'; switchId: string; name: string }
  | { type: 'extractTick'; zoneId: string; remainingSec: number }
  | { type: 'raidEnded'; result: ExtractionResult; status: RaidState['status'] }
  | { type: 'notice'; text: string }
