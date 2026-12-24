import { describe, expect, it } from 'vitest'
import { multiplicacao, notaDap, ordenar, pctLimpar, teto, type Dap, type DapResult } from '../src/shared/propagacao'

const proj = (p: number, enc = 0, dps = 1000): Dap => ({ dps, projeteis: p, encadeia: enc, temArea: false, temProjetil: true })

describe('propagação: teto e nota', () => {
  it('teto = projéteis × (1 + encadeamentos)', () => {
    expect(teto(proj(7, 2))).toBe(21)
    expect(teto(proj(5))).toBe(5)
    expect(teto({ temArea: true, temProjetil: false, area: 2 })).toBeUndefined()
    expect(teto({ temArea: false, temProjetil: false, encadeia: 3 })).toBe(4)
  })
  it('multiplicação só com mais de 1 projétil e encadear', () => {
    expect(multiplicacao(proj(7, 2))).toEqual({ projeteis: 7, encadeia: 2, total: 21 })
    expect(multiplicacao(proj(1, 2))).toBeUndefined()
    expect(multiplicacao(proj(5, 0))).toBeUndefined()
  })
  it('limpar mapa usa área em m² e teto', () => {
    const a: Dap = { temArea: true, temProjetil: false, area: 2, dps: 100 }
    const b: Dap = { ...a, area: 2.2 }
    expect(pctLimpar(a, b)).toBeCloseTo(21, 0)
  })
  it('nota pesa dano e limpar; sem limpar vale só o dano', () => {
    expect(notaDap(proj(5, 0, 1000), proj(7, 0, 900), 0.6)).toBeCloseTo(0.6 * -10 + 0.4 * 40)
    const semNada: Dap = { dps: 100, temArea: false, temProjetil: false }
    expect(notaDap(semNada, { ...semNada, dps: 120 }, 0.3)).toBeCloseTo(20)
  })
  it('ordenar: medidos, depois travados, depois quebra', () => {
    const r: DapResult = {
      group: 1, deItem: false, slots: 3, base: proj(5), atuais: [],
      cands: [
        { id: 'a', nome: 'A', semMapa: 0, familias: [], modo: 'por', depois: proj(5, 0, 1100) },
        { id: 'b', nome: 'B', semMapa: 0, familias: [], modo: 'por', depois: proj(5, 0, 1500), trava: { needLevel: 40 } },
        { id: 'c', nome: 'C', semMapa: 0, familias: [], modo: 'por', quebra: 'x' },
        { id: 'd', nome: 'D', semMapa: 0, familias: [], modo: 'por', depois: proj(7, 0, 1000) }
      ]
    }
    expect(ordenar(r, 0.6).map((c) => c.id)).toEqual(['d', 'a', 'b', 'c'])
  })
})

import { hasTestEngine, testEnginePaths } from './enginePaths'
import { afterAll, beforeAll } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'

const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])

describe.skipIf(!hasTestEngine())('propagação no motor', () => {
  const engine = new EngineProcess(testEnginePaths(), 300000)
  beforeAll(async () => { await engine.start() }, 120000)
  afterAll(async () => { await engine.stop() })

  it('Spark: projéteis do PoB, Chain encadeia, Fork bifurca; só leitura', async () => {
    const c = await engine.request('classes', {})
    const sorc = arr(c.classes).find((x) => x.name === 'Sorceress')!
    await engine.request('new_build', { classId: sorc.id, ascendClassId: arr(sorc.ascendancies)[0]!.id, level: 40 })
    const cat = await engine.request('gem_catalog', {})
    const idDe = (n: string) => [...arr(cat.actives), ...arr(cat.supports)].find((g) => g.name === n)!.id
    const s = await engine.request('gem_group_set', { gems: [{ id: idDe('Spark'), level: 10, quality: 0 }, { id: idDe('Pierce I'), level: 1, quality: 0 }] })
    const antes = s.stats.CombinedDPS
    const tracks = [{ group: 1, active: 1 }]
    const r = await engine.request('propagacao', { tracks, slots: 2, pesoDano: 0.6, seconds: 60 })
    expect(r.skill).toBe('Spark')
    expect(r.base.temProjetil).toBe(true)
    expect(r.base.projeteis).toBeGreaterThan(1)
    expect(r.atuais.map((a) => a.nome)).toEqual(['Pierce I'])
    const chain = r.cands.find((x) => x.nome === 'Chain I')!
    expect(chain.modo).toBe('por')
    expect(chain.depois!.encadeia).toBeGreaterThan(r.base.encadeia ?? 0)
    const fork = r.cands.find((x) => x.nome === 'Fork')!
    expect(fork.depois!.bifurca).toBeGreaterThan(0)
    expect(teto(chain.depois!)).toBeGreaterThan(teto(r.base)!)
    // só leitura
    expect((await engine.request('summary', {})).stats.CombinedDPS).toBe(antes)
    console.log('base', JSON.stringify(r.base), 'cands', r.cands.length, 'parcial', r.parcial)
  }, 200000)
})
