import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { diferencasGuia, juntarProximos, linhasParalelo, metasBatidas, porqueDiscordam, runPassosGuia, runVariacao, supera } from '../src/shared/paralelo'
import { metasDaRef } from '../src/shared/refProfile'
import type { RefProfile } from '../src/shared/montar'
import { FOCOS } from '../src/shared/foco'

describe('paralelo: regras puras', () => {
  it('supera = nota sobe pelo limiar e a falta das metas não sobe', () => {
    expect(supera({ nota: 0, falta: 0 }, { nota: 2, falta: 0 })).toBe(true)
    expect(supera({ nota: 0, falta: 0 }, { nota: 0.2, falta: 0 })).toBe(false)
    expect(supera({ nota: 0, falta: 0 }, { nota: 9, falta: 0.01 })).toBe(false)
    expect(supera({ nota: 0, falta: 0.2 }, { nota: 1, falta: 0.1 })).toBe(true)
  })
  it('metas batidas uma por uma', () => {
    const m = { Life: 100, CombinedDPS: 50, EHPSurvivalTime: 2 } as never
    expect(metasBatidas({ life: 90, dps: 60, tempo: 1 }, m)).toEqual({ batidas: 2, total: 3 })
  })
  it('notas do Ctrl+C: diz quando discordam e por quê', () => {
    const p = porqueDiscordam({ nota: 4, dano: 8, defesa: 0, slot: 'Ring 1' }, { nota: -3, dano: -6, defesa: 0, slot: 'Ring 1' }, [{ id: 'item:Ring 1', tipo: 'item', titulo: 'Anel 1: o seu Anel X em vez do item do guia', detalhe: [], nota: 5 }])
    expect(p).toContain('Discordam')
    expect(p).toContain('o seu Anel X')
    expect(porqueDiscordam({ nota: 4 }, { nota: 3 })).toBeUndefined()
    const l = linhasParalelo({ guia: { nota: 4, slot: 'Ring 1' }, variacaoIgual: true }, (s) => (s === 'Ring 1' ? 'Anel 1' : s))
    expect(l[0]).toBe('contra o guia: nota +4% (Anel 1)')
    expect(l[1]).toContain('igual ao guia')
  })
  it('próximos passos: mistura guia e melhorias; passo que não aproxima fica de fora', () => {
    const r = juntarProximos(
      [{ id: 'a', tipo: 'item', titulo: 'A', detalhe: [], metasAntes: 2, metasDepois: 4, metasTotal: 6, nota: 1, aproxima: 0.3 },
        { id: 'b', tipo: 'item', titulo: 'B', detalhe: [], metasAntes: 2, metasDepois: 2, metasTotal: 6, nota: 0, aproxima: 0 }],
      [{ id: 'm', tipo: 'arvore', titulo: 'M', detalhe: [], nota: 7 }])
    expect(r.map((x) => x.id)).toEqual(['a', 'm'])
    expect(r[0]!.quanto).toContain('metas do alvo 2/6 → 4/6')
    expect(r[1]!.origem).toBe('melhoria')
  })
})

// Guia Plant Oracle (Mobalytics): o "personagem" é a etapa do ato 1 no nível 17 e o guia, a do ato 2 no mesmo nível.
describe.skipIf(!hasTestEngine())('paralelo no motor (guia Plant Oracle)', () => {
  const e = new EngineProcess(testEnginePaths(), 300000)
  beforeAll(async () => { await e.start() }, 120000)
  afterAll(() => e.stop())
  const ler = (f: string) => JSON.parse(readFileSync(resolve(__dirname, 'fixtures', f), 'utf8'))

  it('variação a partir do guia e passos do guia medidos no personagem', async () => {
    const eu = await e.request('from_planner', { ...ler('paralelo-ato1.build'), level: 17 })
    const g = await e.request('from_planner', { ...ler('paralelo-ato2.build'), level: 17 })
    const req = e.request.bind(e) as never
    // personagem: itens e gemas
    await e.request('load_xml', { xml: eu.xml })
    const euEq = await e.request('equipped', {})
    const euArv = await e.request('tree_state', {})
    const euGem = await e.request('gem_groups', {})
    // guia
    await e.request('load_xml', { xml: g.xml })
    await e.request('set_defense', { modo: 'tempo' })
    const prof = (await e.request('ref_profile', {})) as RefProfile
    const sk = await e.request('skills', {})
    const mg = sk.groups.find((x) => x.index === sk.mainGroup)!
    const tracks = [{ group: mg.index, active: mg.mainActive ?? 1 }]
    const skill = mg.actives.find((a) => a.index === tracks[0]!.active)?.name
    const { metas } = metasDaRef(prof, skill)
    const pesos = { dano: 0.5, defesa: 0.5 }
    const gEq = await e.request('equipped', {})
    const gArv = await e.request('tree_state', {})
    const gGem = await e.request('gem_groups', {})
    const meus = euEq.filter((x) => x.raw).map((x) => ({ slot: x.slot, raw: x.raw!, name: x.item?.name ?? x.slot }))
    const t0 = Date.now()
    const v = await runVariacao(req, { tracks, pesos, metas, meusItens: meus, maxTrocas: 4, suportes: true })
    console.log('variação', Date.now() - t0, 'ms', JSON.stringify(v.melhorias.map((m) => [m.titulo, m.nota.toFixed(1)])), v.motivos)
    expect(v.xml.length).toBeGreaterThan(1000)
    expect(v.guia.falta ?? 0).toBeLessThan(1e-6)
    for (const m of v.melhorias) expect(m.nota).toBeGreaterThanOrEqual(0.5)
    // regra global: suporte que o PoB mede como 0 (Burgeon sem tempo de canalização, Zenith sem cálculo) não sai, e
    // suporte com efeito sem cálculo no PoB (Minion Pact: dreno de vida do lacaio) não entra
    const sup = v.melhorias.find((m) => m.tipo === 'suportes')
    if (sup) { expect(sup.titulo).not.toMatch(/trocar .*(Burgeon|Zenith)/); expect(sup.titulo).not.toMatch(/Minion Pact|Extraction/) }
    expect(v.depois.falta ?? 0).toBeLessThanOrEqual((v.guia.falta ?? 0) + 1e-9)

    // passos do guia no personagem
    const dif = diferencasGuia({ eq: gEq, arvore: gArv, gemas: gGem }, { eq: euEq, arvore: euArv, gemas: euGem }, true)
    await e.request('load_xml', { xml: eu.xml })
    const esk = await e.request('skills', {})
    let etr = [{ group: esk.mainGroup!, active: 1 }]
    for (const gr of esk.groups) for (const a of gr.actives) if (a.name === skill) etr = [{ group: gr.index, active: a.index }]
    const t1 = Date.now()
    const passos = await runPassosGuia(req, { tracks: etr, pesos, metas, dif })
    console.log('passos', Date.now() - t1, 'ms', JSON.stringify(passos.map((p) => [p.titulo, p.metasAntes, p.metasDepois, p.nota?.toFixed(1), p.aproxima.toFixed(3), p.erro])))
    expect(passos.length).toBeGreaterThan(0)
    const lista = juntarProximos(passos, v.melhorias)
    console.log(JSON.stringify(lista.map((x) => [x.origem, x.titulo, x.quanto])))
    expect(lista.length).toBeGreaterThan(0)
  }, 600000)
})

// O orquestrador do app: segue o guia (etapas), escolhe a etapa do nível do personagem, procura e dá as notas do Ctrl+C.
describe.skipIf(!hasTestEngine())('Paralelo (orquestrador)', () => {
  const eu = new EngineProcess(testEnginePaths(), 300000)
  beforeAll(async () => { await eu.start() }, 120000)
  afterAll(() => eu.stop())
  const ler = (f: string) => JSON.parse(readFileSync(resolve(__dirname, 'fixtures', f), 'utf8'))

  it('etapa pelo nível, variação, passos e notas do Ctrl+C', async () => {
    const { Paralelo } = await import('../src/main/build/Paralelo')
    const c = await eu.request('from_planner', { ...ler('paralelo-ato1.build'), level: 24 })
    await eu.request('load_xml', { xml: c.xml })
    const estados: string[] = []
    const p = new Paralelo({
      paths: () => testEnginePaths(), principal: () => eu, temPersonagem: () => true,
      settings: () => ({ notaFoco: FOCOS[0]!.id, notaDefesa: 'tempo', enemyType: null, notaObjetivo: 'equilibrio', notaPesoDano: 50 }) as never,
      condicoes: async () => {}, guardar: () => undefined, enviar: (e) => estados.push(e.fase), log: () => {},
      slotPt: (s) => s, noPt: (id, en) => en ?? String(id), gemaPt: (x) => x
    })
    p.seguir({ tipo: 'etapas', nome: 'Plant Oracle', etapas: [{ nome: 'Ato 1', dados: ler('paralelo-ato1.build') }, { nome: 'Ato 2', dados: ler('paralelo-ato2.build') }], escolhida: 0 })
    for (let i = 0; i < 300 && !['pronto', 'erro'].includes(p.estado.fase); i++) await new Promise((r) => setTimeout(r, 500))
    console.log(JSON.stringify({ guia: p.estado.guia, erro: p.estado.erro, melhorias: p.estado.melhorias.length, proximos: p.estado.proximos.map((x) => x.titulo), colunas: p.estado.colunas }))
    expect(p.estado.fase).toBe('pronto')
    expect(p.estado.guia?.etapaAuto).toBe(true)
    expect(p.estado.colunas?.voce?.nivel).toBe(24)
    expect(estados).toContain('procurando melhorias')
    // REGRA (Leandro 17/12): a mesma habilidade nas três colunas; padrão = a principal da pessoa (a da lateral)
    const sk = p.estado.skill!
    expect(sk).toBe(p.estado.colunas?.voce?.skill)
    expect(p.estado.colunas?.voce?.danos?.[sk]).toBeGreaterThan(0)
    expect(p.estado.colunas?.guia?.danos).toBeTruthy()
    // trocar a habilidade no seletor refaz a procura com ela
    const outra = (p.estado.skills ?? []).find((x) => x !== sk && p.estado.colunas?.guia?.danos?.[x] !== undefined)
    if (outra) {
      const n0 = estados.length
      p.escolherSkill(outra)
      for (let i = 0; i < 300 && !(estados.length > n0 + 1 && ['pronto', 'erro'].includes(p.estado.fase)); i++) await new Promise((r) => setTimeout(r, 500))
      expect(p.estado.fase).toBe('pronto')
      expect(p.estado.skill).toBe(outra)
      expect(p.estado.skillEscolhida).toBe(outra)
      p.escolherSkill('')
      expect(p.estado.skillEscolhida).toBeUndefined()
      for (let i = 0; i < 300 && p.estado.fase !== 'pronto'; i++) await new Promise((r) => setTimeout(r, 500))
    }
    const eq = await eu.request('equipped', {})
    const raw = eq.find((x) => x.slot === 'Gloves')?.raw ?? eq.find((x) => x.raw)!.raw!
    const r = await p.avaliarItem(raw)
    console.log(JSON.stringify(r))
    expect(r?.guia).toBeTruthy()
    // o segundo item começa pela build que já está no motor: a resposta tem de ser a mesma
    expect(await p.avaliarItem(raw)).toEqual(r)
    p.fechar()
  }, 600000)
})

describe('paralelo: discordância só com sinais opostos', () => {
  it('+0,7 e +0,4 não discordam; +3 e −1 discordam', () => {
    expect(porqueDiscordam({ nota: 0.7 }, { nota: 0.4 })).toBeUndefined()
    expect(porqueDiscordam({ nota: 3 }, { nota: -1 })).toContain('Discordam')
    expect(porqueDiscordam({ nota: -2 }, { nota: 0 })).toContain('Discordam')
  })
})
