// E2 (plano de evolução, 13/12/2026): únicos e joias automáticos respeitam spirit e mana livres, como as skills de apoio.
// Caso que mostrou o defeito: na Gemling (129 de spirit livre), o app punha o Redblade Banner na mão 2 e o spirit
// ficava em −79 (o estandarte reserva spirit).
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { runAuto } from '../src/shared/itemAuto'

describe.skipIf(!hasTestEngine())('E2: únicos automáticos e spirit', () => {
  const a = new EngineProcess(testEnginePaths(), 900000)
  beforeAll(async () => { await a.start() }, 120000)
  afterAll(async () => { await a.stop() })
  it('Gemling: nenhum único deixa o spirit negativo', async () => {
    await a.request('load_xml', { xml: readFileSync(join(resolve(__dirname, 'golden'), 'builds', 'gemling-totem.xml'), 'utf8') })
    const s0 = (await a.request('summary', {})).stats as Record<string, number>
    expect(s0.SpiritUnreserved).toBeGreaterThan(0)
    const eq = await a.request('equipped', {})
    const r = await runAuto((c, p) => a.request(c as 'item_molds', p as Record<string, never>) as never, {
      tracks: [{ group: 1, active: 2 }], pesos: { dano: 0.5, defesa: 0.5 }, metas: { res: ['Fire', 'Cold', 'Lightning'], req: true },
      uniques: { slots: eq.map((e) => e.slot), jewels: true, level: 100, range: 0.5 }
    })
    for (const p of r.unicos!.passos) expect(p.after.SpiritUnreserved).toBeGreaterThanOrEqual(0)
    expect(r.unicos!.passos.some((p) => p.name.startsWith('Redblade Banner'))).toBe(false)
  }, 1800000)
})

describe.skipIf(!hasTestEngine())('E2: medida da defesa na nota', () => {
  const a = new EngineProcess(testEnginePaths(), 300000)
  beforeAll(async () => { await a.start() }, 120000)
  afterAll(async () => { await a.stop() })
  it('golpes, tempo de sobrevivência e média: o motor manda "Defesa" de acordo e a nota usa essa medida', async () => {
    await a.request('load_xml', { xml: readFileSync(join(resolve(__dirname, 'golden'), 'builds', 'gemling-totem.xml'), 'utf8') })
    const st = async () => (await a.request('summary', {})).stats as Record<string, number>
    const s = await st()
    expect(s.Defesa).toBe(s.TotalNumberOfHits)
    await a.request('set_defense', { modo: 'tempo' })
    expect((await st()).Defesa).toBe(s.EHPSurvivalTime)
    await a.request('set_defense', { modo: 'media' })
    expect((await st()).Defesa).toBeCloseTo(Math.sqrt(s.EHPSurvivalTime! * s.TotalNumberOfHits!), 9)
    // nota das funções automáticas: com peso só na defesa, a nota de uma medida contra ela mesma é 0
    await a.request('set_defense', { modo: 'tempo' })
    const m = await a.request('tree_measure', { tracks: [{ group: 1, active: 2 }], pesos: { dano: 0, defesa: 1 }, metas: {} })
    expect(m.Defesa).toBe(s.EHPSurvivalTime)
    expect(m.nota).toBe(0)
    await a.request('set_defense', { modo: 'golpes' })
  }, 120000)
})
