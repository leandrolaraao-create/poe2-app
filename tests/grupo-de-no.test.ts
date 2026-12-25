import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// Skill que vem de nó da árvore (Infernalist: Summon Infernal Hound do Loyal Hellhound). Quando a árvore muda e o PoB
// refaz o grupo, o número do grupo anda: o app segue falando do mesmo grupo (pela origem) e a skill principal não troca.
describe.skipIf(!hasTestEngine())('grupo de skill que vem de nó', () => {
  const e = new EngineProcess(testEnginePaths(), 300000)
  const r = (c: string, p: object) => e.request(c as never, p as never) as Promise<any>
  beforeAll(async () => { await e.start() }, 300000)
  afterAll(() => e.stop())

  it('tirar e pôr o nó: a principal continua a do nó, e a faixa lida antes mede a mesma skill', async () => {
    await r('load_xml', { xml: readFileSync(resolve(__dirname, '../bench/builds/infernalist-lacaios-minionliger-poeninja.xml'), 'utf8') })
    const g0 = await r('gem_groups', {})
    const principal = g0.groups.find((g: any) => g.index === g0.mainGroup)
    expect(principal.source).toBe('Tree:17754')
    const antes = await r('summary', {})
    await r('tree_dealloc', { id: 17754 })
    const s = await r('tree_alloc', { id: 17754 })
    expect(s.mainSkill.name).toBe(antes.mainSkill.name)
    expect(s.stats.CombinedDPS).toBeCloseTo(antes.stats.CombinedDPS, 6)
    // a faixa com o número lido antes da mudança
    const m = await r('tree_measure', { tracks: [{ group: principal.index, active: 1 }], pesos: { dano: 1, defesa: 0 }, metas: {} })
    expect(m.CombinedDPS ?? m.dps ?? m.base?.CombinedDPS).toBeDefined()
    await r('set_main_skill', { group: principal.index, active: 1 })
    expect((await r('summary', {})).mainSkill.name).toBe(antes.mainSkill.name)
  }, 300000)
})
