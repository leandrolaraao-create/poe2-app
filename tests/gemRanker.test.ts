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
