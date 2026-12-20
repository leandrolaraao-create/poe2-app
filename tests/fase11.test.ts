// Fase 11 (Leandro 20/12/2026): comprar pela build de referência.
// 1) a conta: pesos por mod, busca por soma ponderada, item do anúncio no formato do PoB, preço em divine, ordem;
// 2) o motor: peso_mods e compare_lista; a nota de um anúncio no trade = a nota do mesmo item no Ctrl+C (mesma conta);
// 3) a busca inteira com o trade de mentira (sem rede): pesos na referência (build A), "agora" na sua build (build B).
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { TradeApi } from '../src/main/precos/TradeApi'
import { CompraAlvo } from '../src/main/precos/CompraAlvo'
import {
  consultaPorPeso, ganhoPorDivine, itemDoAnuncio, MAX_FILTROS_PESO, notasDaLista, ordenarCompra, pesosDosMods, precoEmDivine,
  type AnuncioTrade, type LinhaCompra, type PesoModsResult
} from '@shared/compraAlvo'
import { evaluate, notaEntre } from '@shared/evaluate'
import { pesosDe } from '@shared/nota'
import { REF, tabelaCambio, type CambioNomes, type CambioResumo } from '@shared/cambio'
import type { AppSettings } from '@shared/ipc'

const root = resolve(__dirname, '..')
const xmlA = readFileSync(resolve(__dirname, 'fixtures/build-a.xml'), 'utf8')
const xmlB = readFileSync(resolve(__dirname, 'fixtures/build-b.xml'), 'utf8')
const PESOS = pesosDe('equilibrio', 50)

/** anúncio como o fetch do trade devolve (site em inglês) */
function anuncio(id: string, mods: string[], preco: { amount: number; currency: string }, base = 'Gold Ring'): AnuncioTrade {
  return {
    id,
    listing: { indexed: '2026-12-20T00:00:00Z', account: { name: 'vendedor' }, price: { ...preco, type: '~price' } },
    item: { rarity: 'Rare', name: `Anel ${id}`, typeLine: base, baseType: base, ilvl: 80, requirements: [{ name: 'Level', values: [['40', 0]] }], implicitMods: [], explicitMods: mods }
  }
}

describe('fase 11: a conta', () => {
  const pm: PesoModsResult = {
    slot: 'Ring 1', categoria: 'accessory.ring', categoriaPob: 'Ring', base: 'Gold Ring', baseDe: 'referência',
    antes: { CombinedDPS: 100, Defesa: 10, TotalNumberOfHits: 10 }, vazio: { CombinedDPS: 90, Defesa: 9, TotalNumberOfHits: 9 },
    atual: { CombinedDPS: 100, Defesa: 10, TotalNumberOfHits: 10 },
    mods: [
      { id: 'explicit.a', texto: '+# to maximum Life', tipo: 'Explicit', linha: '+50 to maximum Life', valor: 50, faixa: [10, 90], depois: { CombinedDPS: 90, Defesa: 10, TotalNumberOfHits: 10 } },
      { id: 'explicit.b', texto: '#% increased Damage', tipo: 'Explicit', linha: '20% increased Damage', valor: 20, faixa: [10, 30], depois: { CombinedDPS: 99, Defesa: 9, TotalNumberOfHits: 9 } },
      { id: 'explicit.c', texto: 'nada', tipo: 'Explicit', linha: 'nada', valor: 5, faixa: [5, 5], depois: { CombinedDPS: 90, Defesa: 9, TotalNumberOfHits: 9 } },
      { id: 'explicit.d', texto: 'x', tipo: 'Explicit', linha: 'x 3', valor: 3, faixa: [3, 3], depois: { CombinedDPS: 200, Defesa: 9, TotalNumberOfHits: 9 }, naoLeu: true }
    ]
  }
  const pd = pesosDosMods(pm, PESOS)
  it('peso = ganho na nota sobre o item vazio ÷ valor; mod sem ganho fica fora; mod que o PoB não lê = sem dado', () => {
    const vazio = notaEntre(pm.antes, pm.vazio, PESOS).valor!
    expect(vazio).toBeCloseTo(-10)
    // dano 20% de 90 = +10% sobre o vazio -> 99: nota (−1%·0,5 + −10%·0,5) − (−10) = 4,5
    // vida: defesa de 9 para 10 sobre o vazio = (−10%·0,5 + 0) − (−10) = 5; ordem pelo ganho
    expect(pd.mods.map((m) => m.id)).toEqual(['explicit.a', 'explicit.b'])
    expect(pd.mods[1]!.ganho).toBeCloseTo(4.5)
    expect(pd.mods[1]!.peso).toBeCloseTo(4.5 / 20)
    expect(pd.mods[0]!.ganho).toBeCloseTo(5)
    expect(pd.naoLidos).toEqual(['x 3'])
    expect(pd.somaAtual).toBeCloseTo(10)
  })
  it('a busca: soma ponderada com mínimo = metade da peça atual, categoria, não único, nível, ordem pela soma', () => {
    const q = consultaPorPeso(pd, { liga: 'Liga', fracaoMinima: 0.5, nivelMax: 40 })
    expect(q.minimo).toBeCloseTo(5)
    expect(q.corpo).toMatchObject({
      query: {
        status: { option: 'online' },
        filters: { type_filters: { filters: { category: { option: 'accessory.ring' }, rarity: { option: 'nonunique' } } }, req_filters: { filters: { lvl: { max: 40 } } } },
        stats: [{ type: 'weight', value: { min: 5 } }]
      },
      sort: { 'statgroup.0': 'desc' }
    })
    const f = (q.corpo.query as { stats: { filters: { id: string; value: { weight: number } }[] }[] }).stats[0]!.filters
    expect(f.map((x) => x.id).sort()).toEqual(['explicit.a', 'explicit.b'])
    expect(f.find((x) => x.id === 'explicit.a')!.value.weight).toBeCloseTo(0.1)
  })
  it('no máximo 12 filtros (sem login, como o Guia do Exilado) e a reserva "pelo menos 3 destes"', () => {
    const muitos = { ...pd, mods: Array.from({ length: 50 }, (_, i) => ({ id: `e.${i}`, texto: '', linha: '', valor: 1, ganho: 50 - i, peso: 1 })) }
    const q = consultaPorPeso(muitos, { liga: 'L', fracaoMinima: 0.5 })
    expect(q.filtros).toBe(MAX_FILTROS_PESO)
    expect(MAX_FILTROS_PESO).toBe(12)
    const st = (q.contagem.query as { stats: { type: string; value: { min: number }; filters: { id: string }[] }[] }).stats[0]!
    expect(st.type).toBe('count')
    expect(st.value.min).toBe(3)
    expect(st.filters.map((f) => f.id)).toEqual(muitos.mods.slice(0, 12).map((m) => m.id))
    expect(q.contagem.sort).toEqual({ 'stat.e.0': 'desc' })
  })
  it('opção: atributo exigido até o do personagem (str/dex/int no filtro de requisito)', () => {
    const q = consultaPorPeso(pd, { liga: 'L', fracaoMinima: 0.5, nivelMax: 40, atributosMax: { str: 120.6, dex: 55, int: undefined } })
    expect((q.corpo.query as { filters: { req_filters: unknown } }).filters.req_filters).toEqual({ disabled: false, filters: { lvl: { max: 40 }, str: { max: 120 }, dex: { max: 55 } } })
    expect((consultaPorPeso(pd, { liga: 'L', fracaoMinima: 0.5 }).corpo.query as { filters: Record<string, unknown> }).filters.req_filters).toBeUndefined()
  })
  it('peça de hoje que não soma nada: busca sem mínimo', () => {
    expect(consultaPorPeso({ ...pd, somaAtual: 0 }, { liga: 'L', fracaoMinima: 0.5 }).minimo).toBeUndefined()
  })
  it('item do anúncio no formato do PoB (porta do PoB2), limpando as marcas do site', () => {
    const a = anuncio('1', ['+40 to maximum Life', '+20% to [Resistances|Fire Resistance]'], { amount: 1, currency: 'divine' })
    a.item!.implicitMods = ['+8% to [Resistances|Cold Resistance]']
    a.item!.corrupted = true
    expect(itemDoAnuncio(a)).toBe('Rarity: RARE\nAnel 1\nGold Ring\nItem Level: 80\nLevelReq: 40\nImplicits: 1\n+8% to Cold Resistance\n+40 to maximum Life\n+20% to Fire Resistance\nCorrupted')
  })
  it('preço em divine: divine direto; exalted e chaos pelo par direto do câmbio; outra moeda = sem dado', () => {
    const nomes = (JSON.parse(readFileSync(resolve(root, 'data/cambio/nomes.json'), 'utf8')) as { itens: CambioNomes }).itens
    const resumo = JSON.parse(readFileSync(resolve(__dirname, 'fixtures/cambio/resumo-amostra.json'), 'utf8')) as CambioResumo
    const tab = tabelaCambio(resumo, 'Conquerors of Wraeclast', nomes)
    expect(precoEmDivine(2, 'divine', tab)).toBe(2)
    const ex = tab.itens.find((p) => p.id === REF.exalted)!.taxas.divine!.media
    expect(precoEmDivine(10, 'exalted', tab)).toBeCloseTo(10 * ex)
    expect(precoEmDivine(10, 'exalted', undefined)).toBeUndefined()
    expect(precoEmDivine(3, 'alch', tab)).toBeUndefined()
    expect(ganhoPorDivine({ valor: 10, pesos: PESOS, usados: PESOS }, 2)).toBe(5)
    expect(ganhoPorDivine({ valor: -1, pesos: PESOS, usados: PESOS }, 2)).toBeUndefined()
    expect(ganhoPorDivine({ valor: 10, pesos: PESOS, usados: PESOS }, 0)).toBeUndefined()
  })
  it('ordem: pelo alvo (padrão), por divine, agora, preço; sem dado vai para o fim', () => {
    const l = (id: string, alvo?: number, agora?: number, divine?: number): LinhaCompra => ({
      id, nome: id, raw: '', naoLidas: [], divine, alvo: alvo === undefined ? undefined : { valor: alvo, pesos: PESOS, usados: PESOS },
      agora: agora === undefined ? undefined : { valor: agora, pesos: PESOS, usados: PESOS }, porDivine: ganhoPorDivine(alvo === undefined ? undefined : { valor: alvo, pesos: PESOS, usados: PESOS }, divine)
    })
    const xs = [l('a', 5, 1, 10), l('b', 8, 0, 40), l('c', undefined, 3, 1), l('d', 2, 9, 0.5)]
    expect(ordenarCompra(xs, 'alvo').map((x) => x.id)).toEqual(['b', 'a', 'd', 'c'])
    expect(ordenarCompra(xs, 'porDivine').map((x) => x.id)).toEqual(['d', 'a', 'b', 'c'])
    expect(ordenarCompra(xs, 'agora').map((x) => x.id)).toEqual(['d', 'c', 'a', 'b'])
    expect(ordenarCompra(xs, 'preco').map((x) => x.id)).toEqual(['d', 'c', 'a', 'b'])
  })
})

describe.skipIf(!hasTestEngine())('fase 11: o motor', () => {
  let e: EngineProcess
  beforeAll(async () => {
    e = new EngineProcess(testEnginePaths(), 600000)
    await e.start()
    await e.request('load_xml', { xml: xmlA })
  }, 600000)
  afterAll(() => e?.stop())

  it('peso_mods: lista do trade do PoB, base da referência, peça atual = sem mudança', async () => {
    const r = await e.request('peso_mods', { slot: 'Ring 2' })
    expect(r).toMatchObject({ categoria: 'accessory.ring', categoriaPob: 'Ring', baseDe: 'referência' })
    const mods = Array.isArray(r.mods) ? r.mods : []
    expect(mods.length).toBeGreaterThan(50)
    expect(mods.every((m) => /^(explicit|implicit|enchant)\./.test(m.id))).toBe(true)
    const pd = pesosDosMods(r, PESOS)
    expect(pd.mods.length).toBeGreaterThan(5)
    expect(pd.mods.every((m) => m.ganho > 0 && m.peso > 0)).toBe(true)
    // a peça da referência no item vazio, só as linhas de mod: soma > 0
    expect(pd.somaAtual).toBeGreaterThan(0)
  }, 120000)

  it('a nota de um anúncio no trade = a nota do mesmo item no Ctrl+C (mesma conta)', async () => {
    const raw = itemDoAnuncio(anuncio('9', ['+60 to maximum Life', '+30% to [Resistances|Lightning Resistance]', '18% increased Cast Speed'], { amount: 1, currency: 'divine' }))!
    const lista = await e.request('compare_lista', { slot: 'Ring 2', raws: [raw, 'lixo'] })
    const itens = Array.isArray(lista.itens) ? lista.itens : []
    const [daLista, doLixo] = notasDaLista({ before: lista.before, itens }, PESOS)
    expect(doLixo!.nota).toBeUndefined()
    const ctrlc = evaluate(await e.request('compare', { raw, slots: { 'Ring 2': true }, track: [] }), PESOS)
    const s = ctrlc.slots.find((x) => x.slot === 'Ring 2')!
    expect(daLista!.nota!.valor).toBeCloseTo(s.nota!.valor!, 9)
  }, 120000)
})

describe.skipIf(!hasTestEngine())('fase 11: a busca inteira (trade de mentira, sem rede)', () => {
  let principal: EngineProcess
  beforeAll(async () => {
    principal = new EngineProcess(testEnginePaths(), 600000)
    await principal.start()
    await principal.request('load_xml', { xml: xmlB })
  }, 600000)
  afterAll(() => principal?.stop())

  it('pesos na referência, busca pelo peso, cada anúncio no alvo e agora, ordenado pelo alvo', async () => {
    const pedidos: { url: string; body?: unknown }[] = []
    const anuncios = [
      anuncio('r1', ['+80 to maximum Life', '+40% to [Resistances|Fire Resistance]'], { amount: 3, currency: 'divine' }),
      anuncio('r2', ['25% increased Cast Speed', '+1 to Level of all Spell Skills'], { amount: 50, currency: 'exalted' }),
      anuncio('r3', ['+10 to Strength'], { amount: 1, currency: 'alch' })
    ]
    const headers = new Headers({ 'x-rate-limit-rules': 'Ip', 'x-rate-limit-ip': '12:4:10', 'x-rate-limit-ip-state': '1:4:0' })
    const fetchFn = (async (url: string, init?: { body?: string }) => {
      pedidos.push({ url, body: init?.body ? JSON.parse(init.body) : undefined })
      if (url.includes('/api/trade2/search/')) {
        // sem login o site recusa a soma ponderada: o app tenta a contagem na mesma ação
        if ((JSON.parse(init!.body!) as { query: { stats: { type: string }[] } }).query.stats[0]!.type === 'weight') return new Response(JSON.stringify({ error: { code: 2, message: 'Query is too complex.' } }), { status: 400, headers })
        return new Response(JSON.stringify({ id: 'abc', result: ['r1', 'r2', 'r3'], total: 3 }), { status: 200, headers })
      }
      return new Response(JSON.stringify({ result: anuncios }), { status: 200, headers })
    }) as unknown as typeof fetch
    const trade = new TradeApi('teste', fetchFn)
    const st = { notaObjetivo: 'equilibrio', notaPesoDano: 50, notaFoco: 'CombinedDPS', notaDefesa: 'golpes', enemyType: null, conditionsAuto: false, conditionsHonest: false, gameTerms: 'pt' } as unknown as AppSettings
    const progresso: string[] = []
    const c = new CompraAlvo({
      paths: () => testEnginePaths(), principal: () => principal, referencia: () => ({ xml: xmlA, nome: 'Oracle (A)' }),
      settings: () => st, condicoes: async () => undefined, trade: () => trade, cambio: () => undefined, liga: () => 'Liga Teste',
      progresso: (p) => progresso.push(p.etapa), log: () => undefined
    })
    const r = await c.buscar({ slot: 'Ring 1', nivelDoPersonagem: true, max: 100 })
    // soma ponderada recusada (sem login) + contagem aceita + 1 página (3 anúncios), no site em inglês
    expect(pedidos.length).toBe(3)
    expect(pedidos[0]!.url).toBe('https://www.pathofexile.com/api/trade2/search/poe2/Liga%20Teste')
    const corpo = pedidos[0]!.body as { query: { stats: { type: string; filters: unknown[] }[]; filters: { req_filters: { filters: { lvl: { max: number } } } } }; sort: unknown }
    expect(corpo.query.stats[0]!.type).toBe('weight')
    expect(corpo.query.stats[0]!.filters.length).toBe(r.filtros)
    expect(corpo.query.filters.req_filters.filters.lvl.max).toBe(96)
    expect(corpo.sort).toEqual({ 'statgroup.0': 'desc' })
    expect((pedidos[1]!.body as { query: { stats: { type: string }[] } }).query.stats[0]!.type).toBe('count')
    expect(r.contagem).toBe(true)
    expect(r.minimo).toBeUndefined()
    expect(r.avisos.some((a) => a.includes('pelo menos 3'))).toBe(true)
    expect(r.url).toBe('https://br.pathofexile.com/trade2/search/poe2/Liga%20Teste/abc')
    expect(r.semReferencia).toBe(false)
    expect(r.linhas).toHaveLength(3)
    for (const l of r.linhas) {
      expect(typeof l.alvo?.valor).toBe('number')
      expect(typeof l.agora?.valor).toBe('number')
    }
    // preço: divine direto; exalted e alch sem câmbio = sem dado
    expect(r.linhas.find((l) => l.id === 'r1')!.divine).toBe(3)
    expect(r.linhas.find((l) => l.id === 'r2')!.divine).toBeUndefined()
    // as duas builds dão números diferentes para o mesmo anúncio (pesos e alvo não são a sua build)
    expect(r.linhas.some((l) => Math.abs((l.alvo!.valor ?? 0) - (l.agora!.valor ?? 0)) > 0.01)).toBe(true)
    // a nota no alvo do Ctrl+C bate com a do trade para o mesmo item no mesmo lugar
    const r1 = r.linhas.find((l) => l.id === 'r1')!
    const ctrl = await c.notaNoAlvo(r1.raw)
    expect(ctrl?.nome).toBe('Oracle (A)')
    c.fechar()
    expect(progresso).toContain('buscando no trade')
  }, 600000)
})
