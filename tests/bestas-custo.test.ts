import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// "Bestas com custo 0" (achado das builds nível 22, 18/12, PoB 0.26): o PoB mostrava custo 0 nas skills de virote.
// No PoB 0.28 o custo sai do dado da gema (Rapid Shot nível 7 = 2 de mana). Este teste guarda isso.
describe.skipIf(!hasTestEngine())('custo de mana das skills de besta', () => {
  const e = new EngineProcess(testEnginePaths(), 300000)
  const r = (c: string, p: object) => e.request(c as never, p as never) as Promise<any>
  beforeAll(async () => { await e.start() }, 300000)
  afterAll(() => e.stop())

  it('Rapid Shot, Fragmentation Rounds e Permafrost Bolts com besta: custo de mana > 0, como no dado da gema', async () => {
    await r('load_xml', { xml: readFileSync(resolve(__dirname, 'golden/builds/mercenario-96.xml'), 'utf8') })
    await r('unequip', { slot: 'Weapon 2' }).catch(() => {})
    await r('equip', { slot: 'Weapon 1', raw: 'Rarity: Normal\nSturdy Crossbow\nItem Level: 20' })
    const cat = await r('gem_catalog', {})
    for (const nome of ['Rapid Shot', 'Fragmentation Rounds', 'Permafrost Bolts']) {
      const g = cat.actives.find((x: any) => x.name === nome)
      expect(g, nome).toBeDefined()
      await r('gem_group_set', { gems: [{ id: g.id, level: 7, quality: 0 }] })
      const gg = await r('gem_groups', {})
      const s = await r('set_main_skill', { group: gg.groups.length, active: 1 })
      expect(s.mainSkill.disableReason, nome).toBeUndefined()
      expect(s.stats.ManaCost, nome).toBeGreaterThan(0)
    }
  }, 300000)
})
