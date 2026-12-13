// Auditoria 12/12/2026 (build Gemling de Arco Voltaico em totem): peças que o app dizia "render zero" e rendem.
// Cada caso abaixo foi conferido no PoB sozinho (scripts em /mnt/project-files/auditoria-gemling/scripts).
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { motivoZero, rende, rendeMais, type CaixaPeso, type LinhaManual, type Peca } from '../src/shared/pecas'

describe('auditoria das peças (contas)', () => {
  it('rendeMais acha spirit livre e troca o sinal do que é melhor menor', () => {
    const base = { dps: 1, golpes: 1, mais: { SpiritUnreserved: 212, TotemPlacementTime: 0.18 } }
    const r = rendeMais(base, { dps: 1, golpes: 1, mais: { SpiritUnreserved: 195, TotemPlacementTime: 0.2 } })
    expect(r.find((m) => m.key === 'SpiritUnreserved')!.pct).toBeCloseTo((212 / 195 - 1) * 100)
    expect(r.find((m) => m.key === 'TotemPlacementTime')!.pct).toBeGreaterThan(0)
  })
  it('motivoZero: só "nada" quando nenhum número mexe e não há sem dado', () => {
    const base = { dps: 10, golpes: 2, mais: { Spirit: 5 } }
    const p = (x: Partial<Peca>) => ({ id: 'x', tipo: 'notavel', nome: 'x', sem: { dps: 10, golpes: 2, mais: { Spirit: 5 } }, ...x }) as Peca
    expect(motivoZero(base, p({}))).toEqual(['nada'])
    expect(motivoZero(base, p({ conjunto: 2 }))).toEqual(['conjunto2'])
    expect(motivoZero(base, p({ semDado: ['linha'] }))).toEqual(['semDado'])
    expect(motivoZero(base, p({ sem: { dps: 10, golpes: 2, mais: { Spirit: 4 } } }))).toEqual(['outros'])
    expect(motivoZero(base, p({ sem: { dps: 9, golpes: 2 } }))).toBeUndefined()
    expect(motivoZero(base, p({ junto: [{ id: 1, nome: 'y' }], semJunto: { dps: 5, golpes: 2 } }))).toEqual(['caminho'])
  })
})

describe.skipIf(!hasTestEngine())('auditoria das peças (motor, Gemling)', () => {
  const a = new EngineProcess(testEnginePaths(), 300000)
  beforeAll(async () => { await a.start() }, 120000)
  afterAll(async () => { await a.stop() })

  it('peças "zero" que rendem: caminho, skill dada por nó, linhas sem dado, conjunto 2, texto à mão e caixas', async () => {
    const xml = readFileSync(join(resolve(__dirname, 'golden'), 'builds', 'gemling-totem.xml'), 'utf8')
    await a.request('load_xml', { xml })
    const r = await a.request('pecas_chave', { tracks: [{ group: 1, active: 2 }], pesos: { dano: 0.5, defesa: 0.5 }, maxPares: 0 })
    const ps = r.pecas as Peca[]
    const no = (id: number) => ps.find((p) => p.noId === id)!
    const pct = (p: Peca) => rende(r.base.dps, p.sem!.dps)!
    // Implanted Gems: nó de escolha; sem ele sai Neurological Implants (+2 níveis)
    expect(no(60287).junto!.map((j) => j.nome)).toContain('Neurological Implants')
    expect(pct(no(60287))).toBe(0)
    expect(rende(r.base.dps, no(60287).semJunto!.dps)!).toBeGreaterThan(20)
    expect(motivoZero(r.base, no(60287))).toEqual(['caminho'])
    // Essence of Virtue: a Virtuous Barrier sai junto
    expect(no(11641).skillsJunto!.join()).toContain('Virtuous Barrier')
    // Ancestral Bond: o PoB 0.25 já lê "Your Totem Limit is doubled"; a linha de carga continua sem leitura + spirit
    expect(no(45202).semDado).toEqual(['No Charge requirement for placing Totems'])
    expect(rendeMais(r.base, no(45202).sem).map((m) => m.key)).toContain('SpiritUnreserved')
    // nós de maldição do conjunto de arma 2
    expect(no(40345).conjunto).toBe(2)
    expect(r.conjuntoPob).toBe(1)
    // Blasfêmia + Grilhões: tempo de sobrevivência
    const blas = ps.find((p) => p.tipo === 'habilidade' && p.nome.startsWith('Blasphemy'))!
    expect(rendeMais(r.base, blas.sem).find((m) => m.key === 'EHPSurvivalTime')!.pct).toBeGreaterThan(50) // PoB 0.25 (dados da 1.0): +63%; no 0.24 passava de 100%
    // Sione's Temper: efeitos sem mapa no PoB
    expect(ps.find((p) => p.nome === "Sione's Temper")!.statsSemDado!.length).toBeGreaterThan(0)
    // Custom Modifiers: ~49% do dano; a linha "Gain 104%..." é entendida e pesa
    expect(rende(r.base.dps, r.manuais!.sem.dps)!).toBeGreaterThan(60) // dados da 1.0: ~70% (no PoB 0.24 passava de 90%)
    const l104 = (r.manuais!.linhas as LinhaManual[]).find((l) => l.texto.startsWith('Gain 104%'))!
    expect(l104.entende).toBe(true)
    expect(rende(r.base.dps, l104.sem!.dps)!).toBeGreaterThan(15)
    expect((r.manuais!.linhas as LinhaManual[]).find((l) => l.texto === 'Mana Tempest')!.entende).toBe(false)
    // caixas: cargas de poder e # de totens acima do limite
    const cx = r.caixas as CaixaPeso[]
    expect(rende(r.base.dps, cx.find((c) => c.var === 'usePowerCharges')!.sem.dps)!).toBeGreaterThan(1) // dados da 1.0: ~1,5% (no PoB 0.24 passava de 15%)
    // PoB 868135a (dados da 1.0) já lê o limite dobrado do Ancestral Bond: limite 6, nada a avisar
    expect(r.totens).toEqual({ config: 5, limitePob: 6 })
    // ninguém sobra como "não mexe em nada" sem explicação, além do cinto (efeito dele está no texto à mão)
    const nada = ps.filter((p) => motivoZero(r.base, p)?.[0] === 'nada').map((p) => p.nome)
    expect(nada).toEqual(['Darkness Enthroned, Fine Belt'])
  }, 600000)
})
