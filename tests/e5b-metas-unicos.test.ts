// E5b (plano de evolução, Leandro 13/12/2026): metas configuráveis (tempo de sobrevivência, spirit livre, peso de cada
// meta) e modos dos únicos (livre, sem únicos novos, lista de proibidos) com o custo da restrição medido no PoB.
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { runAuto, type AutoParams } from '../src/shared/itemAuto'
import { metasDe } from '../src/shared/treeSolver'
import { metasValidas, relatorioMetas } from '../src/shared/montar'

describe('E5b: metas (tela e solver)', () => {
  it('metas vindas da tela: só números válidos; spirit 0 vale ("nunca negativo"); peso 1 some', () => {
    expect(metasValidas({ res: ['Fire', 'X'], life: -1, tempo: 3.5, spirit: 0, dps: 10, pesos: { tempo: 2, life: 1, mana: -3, dps: 99 } }, false))
      .toEqual({ res: ['Fire'], life: undefined, mana: undefined, es: undefined, tempo: 3.5, spirit: 0, pesos: { tempo: 2, dps: 10 } })
  })
  it('relatório: quanto chega de cada meta', () => {
    const r = relatorioMetas({ res: ['Fire'], tempo: 10, spirit: 0 }, { FireResist: 60, MissingFireResist: 15, EHPSurvivalTime: 5, SpiritUnreserved: -14 })
    expect(r.map((x) => [x.key, x.ok, x.falta])).toEqual([['resFire', false, 0.2], ['tempo', false, 0.5], ['spirit', false, 0.14]])
  })
  it('solver: tempo e spirit viram metas com o peso escolhido', () => {
    const ms = metasDe({ tempo: 10, spirit: 0, pesos: { tempo: 3 } }, {})
    expect(ms.map((m) => [m.nome, m.peso])).toEqual([['tempo', 3], ['spirit', 1]])
    expect(ms[0]!.g({ EHPSurvivalTime: 5 })).toBeCloseTo(-0.5, 9)
    expect(ms[1]!.g({ SpiritUnreserved: -14 })).toBeCloseTo(-0.14, 9)
  })
})

describe.skipIf(!hasTestEngine())('E5b: motor', () => {
  const a = new EngineProcess(testEnginePaths(), 900000)
  const xml = readFileSync(join(resolve(__dirname, 'golden'), 'builds', 'gemling-totem.xml'), 'utf8')
  const tracks = [{ group: 1, active: 2 }]
  const pesos = { dano: 0.5, defesa: 0.5 }
  beforeAll(async () => { await a.start(); await a.request('load_xml', { xml }) }, 120000)
  afterAll(async () => { await a.stop() })
  const req = ((c: string, p: unknown) => a.request(c as 'item_molds', p as Record<string, never>)) as never

  it('falta das metas: tempo de sobrevivência e spirit livre, com peso', async () => {
    const s = (await a.request('summary', {})).stats as Record<string, number>
    const t = s.EHPSurvivalTime!
    const m1 = await a.request('tree_measure', { tracks, pesos, metas: { tempo: t * 2 } })
    expect(m1.falta).toBeCloseTo(0.5, 6)
    const m2 = await a.request('tree_measure', { tracks, pesos, metas: { tempo: t * 2, pesos: { tempo: 3 } } })
    expect(m2.falta).toBeCloseTo(1.5, 6)
    const sp = s.SpiritUnreserved!
    const m3 = await a.request('tree_measure', { tracks, pesos, metas: { spirit: sp + 50 } })
    expect(m3.falta).toBeCloseTo(50 / Math.max(100, sp + 50), 6)
    expect((await a.request('tree_measure', { tracks, pesos, metas: { spirit: 0 } })).falta).toBe(0)
  }, 120000)

  it('únicos: "sem únicos novos" não troca nada e mostra o custo; "proibidos" deixa de fora só os da lista', async () => {
    const base: AutoParams = { tracks, pesos, metas: { res: ['Fire', 'Cold', 'Lightning'], req: true } }
    const livre = await runAuto(req, { ...base, uniques: { slots: ['Belt'], level: 100, range: 0.5 } })
    await a.request('load_xml', { xml })
    const sem = await runAuto(req, { ...base, uniques: { slots: ['Belt'], level: 100, range: 0.5, modo: 'sem' } })
    await a.request('load_xml', { xml })
    expect(sem.unicos!.passos).toEqual([])
    expect(sem.unicos!.motivo).toBe('sem únicos novos (escolha sua)')
    expect(sem.unicos!.custo!.total).toBeGreaterThan(0)
    expect(sem.unicos!.custo!.medidos).toBe(sem.unicos!.custo!.total)
    // o custo da restrição é o melhor único de fora: o mesmo que o modo livre escolhe primeiro
    const primeiro = livre.unicos!.passos[0]?.name
    expect(primeiro).toBeDefined()
    expect(sem.unicos!.custo!.melhores[0]!.name).toBe(primeiro)
    if (primeiro) {
      const pr = await runAuto(req, { ...base, uniques: { slots: ['Belt'], level: 100, range: 0.5, modo: 'proibidos', proibidos: [primeiro] } })
      await a.request('load_xml', { xml })
      expect(pr.unicos!.passos.some((p) => p.name === primeiro)).toBe(false)
      expect(pr.unicos!.custo!.melhores.every((m) => m.name === primeiro)).toBe(true)
    }
  }, 1800000)
})

describe.skipIf(!hasTestEngine())('E5b: pacote aplicado como bloco', () => {
  const a = new EngineProcess(testEnginePaths(), 600000)
  beforeAll(async () => { await a.start() }, 120000)
  afterAll(async () => { await a.stop() })
  it('Archmage + Eldritch Battery entram juntos; a gema travada fica nas skills de apoio; a nota do bloco bate com a medida do pacote', async () => {
    await a.request('load_xml', { xml: readFileSync(join(resolve(__dirname, 'fixtures', 'e5'), 'gemling-app-0.1.72.xml'), 'utf8') })
    const gg = await a.request('gem_groups', {})
    const tracks = [{ group: gg.mainGroup!, active: 2 }]
    const r = await a.request('pacotes', { tracks })
    const { listaPacotes } = await import('../src/shared/pacotes')
    const p = listaPacotes(r).find((x) => x.escalonador.nome === 'Archmage' && x.conversor.nome === 'Eldritch Battery')!
    const antes = await a.request('tree_measure', { tracks, pesos: { dano: 1, defesa: 0 }, metas: {} })
    // como a tela faz: o nó com o caminho e a gema num grupo novo
    await a.request('tree_alloc', { id: p.conversor.id as number })
    await a.request('gem_group_set', { gems: [{ id: p.escalonador.id as string, level: p.escalonador.nivel ?? 1, quality: 0 }] })
    const depois = await a.request('tree_measure', { tracks, pesos: { dano: 1, defesa: 0 }, metas: {}, ref: { Foco: antes.Foco, Defesa: antes.Defesa } })
    expect(depois.nota!).toBeCloseTo(p.junto.dps!, 1)
    // skills de apoio sem "manter": a gema travada do pacote não é desligada
    const prep = await a.request('buff_auto_prepare', { tracks, keep: false, keepIds: [p.escalonador.id as string] })
    expect(prep.desligados.length === 0 || !Object.values(prep.desligados).some((d) => d.name === 'Archmage')).toBe(true)
    // spirit livre como meta (0 = nunca negativo): a falta aparece se o pacote deixou negativo
    const m = await a.request('tree_measure', { tracks, pesos: { dano: 1, defesa: 0 }, metas: { spirit: 0 } })
    if ((m.SpiritUnreserved ?? 0) < 0) expect(m.falta).toBeGreaterThan(0)
  }, 600000)
})
