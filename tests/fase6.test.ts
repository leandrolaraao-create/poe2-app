// Fase 6: 6a câmbio oficial (Currency Exchange) e 6b busca do item no trade oficial.
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { REF, acharPorNome, ligaPadrao, nomeEPilha, tabelaCambio, textoTaxas, type CambioNomes, type CambioResumo } from '@shared/cambio'
import { consultaTrade, minimoBusca, urlTrade, urlTradeValida } from '@shared/tradeLink'
import { ModDictionary } from '../src/main/item/modDictionary'
import { parseCtrlC } from '../src/main/item/ctrlc'
import { loadBaseResolver, loadBaseResolverEn } from '../src/main/item/baseNames'
import { buscaDoItem } from '../src/main/precos/buscaItem'
import { Cambio } from '../src/main/precos/Cambio'
import { LimiteTrade, TradeApi, regrasLimite } from '../src/main/precos/TradeApi'
import { textoAnuncios, type BuscaTrade } from '@shared/tradeLink'

const root = resolve(__dirname, '..')
const nomes = (JSON.parse(readFileSync(resolve(root, 'data/cambio/nomes.json'), 'utf8')) as { itens: CambioNomes }).itens
const resumo = JSON.parse(readFileSync(resolve(__dirname, 'fixtures/cambio/resumo-amostra.json'), 'utf8')) as CambioResumo
const LIGA = 'Conquerors of Wraeclast'

describe('6a: nomes do câmbio (tabela BaseItemTypes do jogo)', () => {
  it('as moedas de referência têm o nome que o jogo mostra', () => {
    expect(nomes[REF.divine]).toEqual(['Divine Orb', 'Orbe Divino'])
    expect(nomes[REF.exalted]).toEqual(['Exalted Orb', 'Orbe Exaltado'])
    expect(nomes[REF.chaos]).toEqual(['Chaos Orb', 'Orbe do Caos'])
  })
  it('todo item da amostra do câmbio tem nome', () => {
    const ids = new Set(resumo.markets.flatMap((m) => m.market_pair))
    expect([...ids].filter((i) => !nomes[i])).toEqual([])
  })
})

describe('6a: preço pela média da hora (quantidade negociada)', () => {
  const tab = tabelaCambio(resumo, LIGA, nomes)
  it('liga padrão = a de mais pares, sem HC e sem liga privada', () => {
    expect(ligaPadrao(resumo)).toBe(LIGA)
  })
  it('média = negociado da moeda ÷ negociado do item, só no par direto', () => {
    const chaos = tab.itens.find((p) => p.id === REF.chaos)!
    const m = resumo.markets.find((x) => x.league === LIGA && x.market_pair.includes(REF.chaos) && x.market_pair.includes(REF.divine))!
    expect(chaos.taxas.divine!.media).toBeCloseTo(m.volume_traded[REF.divine]! / m.volume_traded[REF.chaos]!, 10)
    expect(chaos.taxas.divine!.volumeItem).toBe(m.volume_traded[REF.chaos])
    // faixa: das taxas vistas na hora, na mesma unidade
    expect(chaos.taxas.divine!.faixa[0]).toBeLessThanOrEqual(chaos.taxas.divine!.faixa[1])
  })
  it('acha pelo nome em inglês e em português; pilha multiplica', () => {
    const a = acharPorNome(tab, 'Divine Orb'), b = acharPorNome(tab, 'Orbe Divino')
    expect(a).toBeTruthy()
    expect(a).toBe(b)
    if (!a || a === 'ambiguo') throw new Error('sem preço')
    expect(textoTaxas(a)).toMatch(/ex/)
    expect(textoTaxas(a, 3)).not.toBe(textoTaxas(a))
  })
  it('lê nome e pilha do Ctrl+C', () => {
    expect(nomeEPilha('Item Class: Stackable Currency\nRarity: Currency\nDivine Orb\n--------\nStack Size: 3/20\n--------\nRandomises the numeric values\n')).toEqual({ nome: 'Divine Orb', pilha: 3 })
    expect(nomeEPilha('Classe do Item: Moeda Empilhável\nRaridade: Moeda\nOrbe Divino\n--------\nTamanho da Pilha: 1.234/5.000\n')).toEqual({ nome: 'Orbe Divino', pilha: 1234 })
  })
})

describe('6a: busca do resumo (um pedido por hora, 429 respeitado)', () => {
  const H = 1_797_501_600
  const resp = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers })
  it('pede a hora anterior; se vier vazia, a de antes; não pede de novo na mesma hora', async () => {
    const pedidos: string[] = []
    const fetchFn = (async (u: string) => {
      pedidos.push(u)
      return u.endsWith(String(H - 3600)) ? resp({ next_change_id: H - 3600, markets: [] }) : resp({ ...resumo, next_change_id: H - 3600 })
    }) as unknown as typeof fetch
    const c = new Cambio(nomes, mkdtempSync(join(tmpdir(), 'cambio-')), 'teste', fetchFn, () => (H + 120) * 1000)
    await c.atualizar()
    expect(pedidos.map((p) => p.split('/').pop())).toEqual([String(H - 3600), String(H - 7200)])
    expect(c.estado().ok).toBe(true)
    expect(c.tabela()?.liga).toBe(LIGA)
    await c.atualizar()
    expect(pedidos.length).toBe(2)
  })
  it('429: guarda o erro e não insiste até o tempo pedido', async () => {
    let n = 0
    const fetchFn = (async () => { n++; return resp({}, 429, { 'retry-after': '120' }) }) as unknown as typeof fetch
    let agora = H * 1000
    const c = new Cambio(nomes, mkdtempSync(join(tmpdir(), 'cambio-')), 'teste', fetchFn, () => agora)
    await c.atualizar()
    expect(c.estado().erro).toMatch(/120 s/)
    agora += 60_000
    await c.atualizar()
    expect(n).toBe(1)
  })
})

describe('6b: busca no trade oficial', () => {
  const d = (f: string) => JSON.parse(readFileSync(resolve(root, 'data/trade2', f), 'utf8'))
  const dict = new ModDictionary(d('stats-ptbr.json'), d('stats-en.json'))
  const basesEn = loadBaseResolverEn(d('items-en.json'))
  const basesPt = loadBaseResolver(d('items-ptbr.json'), d('items-en.json'))
  it('mínimo = média dos valores × fração, para baixo', () => {
    expect(minimoBusca([27], 0.8)).toBe(21)
    expect(minimoBusca([1.9], 0.8)).toBe(1.5)
    expect(minimoBusca([10, 20], 1)).toBe(15)
    expect(minimoBusca([-5], 0.8)).toBeUndefined()
  })
  it('elmo raro (cliente en): base + mods explícitos ligados, ids da lista oficial', () => {
    const t = readFileSync(resolve(__dirname, 'fixtures/ctrlc-en/02-raro-elmo.txt'), 'utf8')
    const b = buscaDoItem(parseCtrlC(t, dict, basesEn), dict, LIGA, 0.8)!
    expect(b.busca.base).toBe('Twig Circlet')
    expect(b.busca.nome).toBeUndefined()
    const ids = b.busca.filtros.map((f) => f.id)
    expect(ids.every((i) => i.startsWith('explicit.stat_'))).toBe(true)
    const vida = b.busca.filtros.find((f) => f.texto === '+27 to maximum Life')!
    expect(vida.min).toBe(21)
    expect(vida.desligado).toBe(false)
    const url = urlTrade(b.busca)
    expect(url.startsWith('https://pathofexile2.com/trade/search/poe2/Conquerors%20of%20Wraeclast?q=')).toBe(true)
    expect(urlTradeValida(url)).toBe(true)
    const q = JSON.parse(decodeURIComponent(url.split('?q=')[1]!))
    expect(q).toEqual(consultaTrade(b.busca))
    expect(q.query.type).toBe('Twig Circlet')
  })
  it('único: busca pelo nome, mods desligados', () => {
    const t = readFileSync(resolve(__dirname, 'fixtures/ctrlc-en/01-unico-varinha.txt'), 'utf8')
    const p = parseCtrlC(t, dict, basesEn)
    const b = buscaDoItem(p, dict, LIGA, 0.8)!
    expect(b.busca.nome).toBe(p.name)
    expect(b.busca.filtros.every((f) => f.desligado)).toBe(true)
  })
  it('cliente pt: site br, nomes em pt', () => {
    const t = readFileSync(resolve(__dirname, 'fixtures/ctrlc-ptbr/02-raro-elmo.txt'), 'utf8')
    const b = buscaDoItem(parseCtrlC(t, dict, basesPt), dict, LIGA, 0.8)!
    expect(urlTrade(b.busca).startsWith('https://pathofexile2.com/br/trade/search/poe2/')).toBe(true)
  })
  it('todas as amostras: a maioria das linhas vira filtro, nenhuma inventada', () => {
    let total = 0, fora = 0
    for (const [dir, bases] of [['ctrlc-en', basesEn], ['ctrlc-ptbr', basesPt]] as const) {
      for (const f of readdirSync(resolve(__dirname, 'fixtures', dir)).filter((x) => x.endsWith('.txt'))) {
        const b = buscaDoItem(parseCtrlC(readFileSync(resolve(__dirname, 'fixtures', dir, f), 'utf8'), dict, bases), dict, LIGA, 0.8)
        if (!b) continue
        total += b.busca.filtros.length + b.fora.length
        fora += b.fora.length
        for (const fl of b.busca.filtros) expect(fl.id).toMatch(/^(explicit|implicit|rune|enchant)\./)
      }
    }
    expect(total).toBeGreaterThan(50)
    expect(fora / total).toBeLessThan(0.2)
  })
  it('só abre endereços do trade oficial', () => {
    expect(urlTradeValida('https://evil.example/trade2/x')).toBe(false)
    expect(urlTradeValida('http://pathofexile2.com/trade/search/poe2/x')).toBe(false)
    expect(urlTradeValida('https://www.pathofexile.com/trade2/search/poe2/x')).toBe(false)
    expect(urlTradeValida('https://www.pathofexile.com/forum')).toBe(false)
  })
})

describe('6c: consulta do trade (uma por tecla, limite do site respeitado)', () => {
  const busca: BuscaTrade = { lang: 'en', liga: LIGA, rarity: 'RARE', base: 'Twig Circlet', filtros: [{ id: 'explicit.stat_3299347043', texto: '+27 to maximum Life', min: 21 }] }
  const lim = { 'x-rate-limit-rules': 'Ip', 'x-rate-limit-ip': '5:10:60,15:60:300', 'x-rate-limit-ip-state': '1:10:0,1:60:0' }
  it('lê as regras do cabeçalho', () => {
    expect(regrasLimite('5:10:60,15:60:300')).toEqual([[5, 10, 60], [15, 60, 300]])
  })
  it('busca + 1 página: total, preços na ordem, url da busca', async () => {
    const pedidos: { u: string; m?: string; body?: string }[] = []
    const fetchFn = (async (u: string, o?: RequestInit) => {
      pedidos.push({ u, m: o?.method, body: o?.body as string })
      if (u.includes('/search/')) return new Response(JSON.stringify({ id: 'Abc', result: ['a', 'b'], total: 42 }), { headers: lim })
      return new Response(JSON.stringify({ result: [{ listing: { indexed: '2026-12-17T10:00:00Z', price: { amount: 1, currency: 'exalted' } } }, { listing: { price: { amount: 2, currency: 'divine' } } }] }), { headers: lim })
    }) as unknown as typeof fetch
    const api = new TradeApi('t', fetchFn)
    const r = await api.consultar(busca)
    expect(pedidos[0]!.u).toBe('https://pathofexile2.com/api/trade/search/poe2/Conquerors%20of%20Wraeclast')
    expect(pedidos[0]!.m).toBe('POST')
    expect(JSON.parse(pedidos[0]!.body!).query.type).toBe('Twig Circlet')
    expect(pedidos[1]!.u).toBe('https://pathofexile2.com/api/trade/fetch/a,b?query=Abc&realm=poe2')
    expect(r.total).toBe(42)
    expect(textoAnuncios(r.anuncios)).toBe('1 ex · 2 div')
    expect(r.url).toBe('https://pathofexile2.com/trade/search/poe2/Conquerors%20of%20Wraeclast/Abc')
  })
  it('sem folga na janela: não pede e diz quanto esperar', () => {
    let t = 0
    const l = new LimiteTrade(() => t)
    l.ler(new Headers({ 'x-rate-limit-rules': 'Ip', 'x-rate-limit-ip': '5:10:60', 'x-rate-limit-ip-state': '4:10:0' }))
    expect(l.espera(2)).toBe(10_000)
    t = 10_000
    expect(l.espera(2)).toBe(0)
  })
  it('castigo (429 / Retry-After): espera o tempo pedido', async () => {
    let n = 0
    const fetchFn = (async () => { n++; return new Response('{}', { status: 429, headers: { 'retry-after': '60' } }) }) as unknown as typeof fetch
    let t = 0
    const api = new TradeApi('t', fetchFn, () => t)
    expect((await api.consultar(busca)).erro).toMatch(/esperar/)
    t = 30_000
    const r = await api.consultar(busca)
    expect(r.erro).toMatch(/espere 30 s/)
    expect(n).toBe(1)
  })
})
