import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// 0.1.91 (P4, regra 3): segurar e soltar. Ember Fusillade: "5% more Damage for each previous Ember fired in sequence"
// (dado da gema, o PoB não aplica); quantos por rajada é escolha da pessoa (padrão = máximo da gema).
describe.skipIf(!hasTestEngine())('segurar e soltar (Fuzilamento)', () => {
  const e = new EngineProcess(testEnginePaths(), 300000)
  const req = ((c: string, p: object) => e.request(c as never, p as never)) as any
  beforeAll(async () => { await e.start(); await req('load_xml', { xml: readFileSync(join(__dirname, 'fixtures', 'ritmo', 'fuzilamento-nivel22.xml'), 'utf8') }) }, 300000)
  afterAll(() => e.stop())

  it('padrão = máximo da gema; média = 1 + 5% × (N − 1) / 2; 1 por rajada = sem bônus', async () => {
    const s = await req('summary', {})
    expect(s.mainSkill.name).toBe('Ember Fusillade')
    const r = s.rajada
    expect(r.porRajada).toBe(r.maximo)
    expect(r.bonusPorAnterior).toBe(5)
    expect(r.fator).toBeCloseTo(1 + 0.05 * (r.maximo - 1) / 2, 9)
    const um = (await req('set_rajada', { n: 1 })).summary
    expect(um.rajada.dps).toBe(0)
    expect(r.dps).toBeGreaterThan(0)
    expect(um.stats.CombinedDPS).toBeLessThan(s.stats.CombinedDPS - r.dps + 1e-6)
    await req('set_rajada', { n: null })
  }, 300000)
})
