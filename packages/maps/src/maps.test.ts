import { describe, expect, it } from 'vitest'
import { LOOT_ARCHETYPES } from '@gray-zone/loot'
import {
  getAshtideStatus,
  getMapMeta,
  MAP_LIST,
  OLD_PORT_ZONES,
  validateMapCatalogContainers,
  WORLD_LORE,
} from './index.js'

describe('地图与势力目录（map.txt）', () => {
  it('世界观主地名、势力与固定稀缺点齐全', () => {
    expect(WORLD_LORE.region).toBe('临渊封锁带')
    expect(WORLD_LORE.city).toBe('雾港市')
    expect(WORLD_LORE.disaster.name).toBe('灰潮')
    expect(WORLD_LORE.playerSquad.name).toBe('微光回收队')
    const orgNames = WORLD_LORE.organizations.map((o) => o.name)
    expect(orgNames).toEqual(expect.arrayContaining(['灰岸生物', '深潮能源', '北岸重工']))
  })

  it('六张地图顺序、名称、分区与定位忠实于 map.txt', () => {
    expect(MAP_LIST.map((m) => m.name)).toEqual(['旧港区', '雾港站', '潮岸核电站', '灰岸生物', '北岸区', '对峙港'])
    expect(MAP_LIST[0]!.zones).toEqual(['集装箱区', '旧仓库区', '旧港区总部'])
    expect(MAP_LIST[1]!.zones).toHaveLength(6)
    expect(MAP_LIST[2]!.zones).toHaveLength(8)
    expect(MAP_LIST[3]!.zones).toHaveLength(4)
    expect(MAP_LIST[4]!.zones).toHaveLength(4)
    expect(MAP_LIST[5]!.zones).toHaveLength(7)
    expect(MAP_LIST[0]!.playable).toBe(true)
    expect(MAP_LIST.slice(1).every((m) => !m.playable)).toBe(true)
    expect(MAP_LIST[0]!.positioning).toContain('入门图')
    expect(MAP_LIST[5]!.faction).toContain('莫纳连队')
  })

  it('所有地图特色容器 ID 均指向已登记容器原型且名称与 container.txt 对应', () => {
    expect(validateMapCatalogContainers()).toEqual([])
    for (const m of MAP_LIST) {
      for (const cid of m.specialContainerIds) {
        expect(LOOT_ARCHETYPES[cid]).toBeDefined()
      }
    }
    // 旧港区 3 个特色容器
    expect(MAP_LIST[0]!.specialContainerIds).toEqual(['sea_container_loot', 'customs_lockbox', 'crane_control_box'])
    expect(getMapMeta('old_port').zoneRects).toEqual(OLD_PORT_ZONES)
    expect(OLD_PORT_ZONES.map((z) => z.name)).toEqual(['集装箱区', '旧仓库区', '旧港区总部'])
  })

  it('灰潮状态纯函数确定性：间歇期 -> 静默脉冲 -> 最后回涌阶段', () => {
    const a = getAshtideStatus(30, 1500)
    expect(a.phase).toBe('calm')
    const b = getAshtideStatus(5, 1500)
    expect(b.phase).toBe('pulse')
    expect(b.intensity).toBeGreaterThan(0)
    const c = getAshtideStatus(1400, 1500)
    expect(c.phase).toBe('final')
    expect(getAshtideStatus(5, 1500)).toEqual(getAshtideStatus(5, 1500))
  })
})
