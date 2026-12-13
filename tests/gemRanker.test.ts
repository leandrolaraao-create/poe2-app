import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { choose, combinations, family, poolFor, rankGems } from '../src/main/build/GemRanker'

describe('ranking de gemas (sem motor)', () => {
  it('combinações e famílias de tier', () => {
    expect(combinations([1, 2, 3, 4], 2)).toHaveLength(6)
    expect(combinations([1, 2], 3)).toEqual([])
    expect(family('Pierce III')).toBe('Pierce')
    expect(family('Rapid Casting II')).toBe('Rapid Casting')
    expect(family('Deliberation')).toBe('Deliberation')
    expect(choose(20, 3)).toBe(1140)
    for (let k = 1; k <= 5; k++) expect(choose(poolFor(k), k)).toBeLessThanOrEqual(3000)
    expect(poolFor(3)).toBe(20)
    expect(poolFor(5)).toBe(14)
  })
})

describe.skipIf(!hasTestEngine())('ranking de gemas no motor real (build B, nível 96)', () => {
  const e = new EngineProcess(testEnginePaths())
  beforeAll(async () => {
    await e.start()
    await e.request('load_xml', { xml: readFileSync(resolve(__dirname, 'fixtures/build-b.xml'), 'utf8') })
  })
  afterAll(() => e.stop())
  const req = ((c: never, p: never) => e.request(c, p)) as unknown as Parameters<typeof rankGems>[0]

  it('rápido: cada skill com até N suportes, sem tier repetido, DPS com suportes >= sozinha, build intacta', async () => {
    const before = await e.request('summary')
    const progress: number[] = []
    const r = await rankGems(req, { mode: 'rapido', slots: 3, topSkills: 3, onProgress: (p) => progress.push(p.done) })
    expect(r.usable.length).toBeGreaterThanOrEqual(3)
    for (const row of r.usable) {
      expect(row.supports.length).toBeLessThanOrEqual(3)
      expect(new Set(row.supports.map(family)).size).toBe(row.supports.length)
      expect(row.dps!).toBeGreaterThanOrEqual(row.baseDps!)
    }
    expect(progress.length).toBeGreaterThan(0)
    const after = await e.request('summary')
    expect(after.stats.CombinedDPS).toBe(before.stats.CombinedDPS)
  }, 120000)

  it('completo acha pelo menos o mesmo DPS do rápido (mesma skill), e cancelar para', async () => {
    const fast = await rankGems(req, { mode: 'rapido', slots: 2, topSkills: 1 })
    const full = await rankGems(req, { mode: 'completo', slots: 2, topSkills: 1, poolSize: 8 })
    const f = fast.usable[0]!, c = full.usable.find((x) => x.name === f.name)!
    expect(c.dps!).toBeGreaterThanOrEqual(f.dps! - 1e-6)
    let n = 0
    const cut = await rankGems(req, { mode: 'completo', slots: 2, topSkills: 3, cancelled: () => ++n > 3 })
    expect(cut.cancelled).toBe(true)
  }, 180000)
})

describe.skipIf(!hasTestEngine())('ranking de gemas: personagem nível 2 (tiers do jogo)', () => {
  const e = new EngineProcess(testEnginePaths())
  const xml = readFileSync(resolve(__dirname, 'fixtures/build-b.xml'), 'utf8')
  const at = (lvl: number) => e.request('load_xml', { xml: xml.replace(/(<Build [^>]*?level=")\d+"/, `$1${lvl}"`) })
  beforeAll(async () => { await e.start() })
  afterAll(() => e.stop())

  it('nível 2: só skills tier I (gema nv 1) e suportes tier 1; Detonate Dead (tier VII) bloqueada', async () => {
    await at(2)
    const cat = await e.request('gem_catalog', {})
    expect(cat.level).toBe(2)
    expect(cat.skillGemLevel).toBe(1)
    expect(cat.supportLevel).toBe(1)
    const act = cat.actives as import('../src/shared/engine').GemInfo[]
    const sup = cat.supports as import('../src/shared/engine').GemInfo[]
    for (const g of act.filter((g) => g.usable && (g.tier ?? 0) >= 1)) { expect(g.tier).toBe(1); expect(g.level).toBe(1) }
    for (const g of sup.filter((g) => g.usable && (g.tier ?? 0) >= 1)) expect(g.tier).toBe(1)
    const dd = act.find((g) => g.name === 'Detonate Dead')!
    expect(dd.usable).toBe(false)
    expect(dd.needLevel).toBe(22)
    expect(act.find((g) => g.name === 'Spark')!.level).toBe(1)
    // 1.0: Fire Penetration II "can no longer be obtained" (nota oficial) e veio com Tier 0 no PoB; o ranking deixa
    // de fora tier 0. A checagem de tier passa para o Chain III (tier 5 na 1.0).
    expect(sup.find((g) => g.name === 'Fire Penetration II')!.tier).toBe(0)
    const ep = sup.find((g) => g.name === 'Chain III')!
    expect(ep.usable).toBe(false)
    expect(ep.needSupportGem).toBe(5)
  })

  it('par Centelha + Parede de Fogo: o PoB liga a caixa da travessia e o DPS da Centelha sobe', async () => {
    await at(2)
    const cat = await e.request('gem_catalog', {})
    const id = (n: string) => (cat.actives as { id: string; name: string }[]).find((g) => g.name === n)!.id
    const r = await e.request('gem_pairs', { active: id('Spark'), supports: [], partners: [id('Flame Wall')] })
    const p = (r.pairs as import('../src/shared/engine').ComboResult[])[0]!
    expect(p.checks).toEqual(['Projectile Travelled through?'])
    expect(p.dps!).toBeGreaterThan(r.base.dps! * 1.1)
    // a build volta ao que era (nada de grupo ou caixa sobrando)
    const again = await e.request('gem_pairs', { active: id('Spark'), supports: [], partners: [] })
    expect(again.base.dps).toBe(r.base.dps)
  })

  it('nível 3: Spark nv 2 (como no jogo: "Nível 2, requer nível 3"); suporte escolhido à mão', async () => {
    await at(3)
    const cat = await e.request('gem_catalog', { supportLevel: 3 })
    expect((cat.actives as { name: string; level?: number }[]).find((g) => g.name === 'Spark')!.level).toBe(2)
    expect(cat.supportLevel).toBe(3)
    expect(cat.autoSupportLevel).toBe(2)
  })
})

