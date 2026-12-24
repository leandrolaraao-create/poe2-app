// Fase 18a: preço em cima das casas do baú, sem ler a tela.
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { calcularAjuste, casasDa, casasDoAjuste, casasNaTela, meio, precoDaCasa, type BauLayout, type BauPayload, type Ponto } from '@shared/bau'
import { REF, tabelaCambio, type CambioNomes, type CambioResumo } from '@shared/cambio'
import { Bau } from '../src/main/precos/Bau'
import { DEFAULT_SETTINGS, sanitize } from '../src/main/settings/Settings'

const root = resolve(__dirname, '..')
const ler = <T>(f: string): T => JSON.parse(readFileSync(resolve(root, f), 'utf8')) as T
const layout = ler<BauLayout>('data/bau/layout.json')
const nomes = ler<{ itens: CambioNomes }>('data/cambio/nomes.json').itens
const tab = tabelaCambio(ler<CambioResumo>('tests/fixtures/cambio/resumo-amostra.json'), 'Conquerors of Wraeclast', nomes)
const moeda = layout.abas.find((a) => a.id === 'CurrencyStash')!
const JANELA = { larg: 1920, alt: 1080 }
/** tela de mentira: onde o jogo desenharia o ponto da tabela */
const K = 0.675, OX = 17, OY = 130
const naTela = (p: Ponto): Ponto => ({ x: OX + p.x * K, y: OY + p.y * K })

describe('18a: layout das abas (tabelas do jogo)', () => {
  it('nove abas, casas com item, sem sobreposição e dentro da largura de 12 casas comuns', () => {
    expect(layout.abas.map((a) => a.id)).toEqual(['CurrencyStash', 'EssenceStash', 'SocketableStash', 'RitualStash', 'DeliriumStash', 'BreachStash', 'AbyssStash', 'ExpeditionStash', 'FragmentStash'])
    for (const a of layout.abas) for (const c of a.casas) {
      expect(c.id.startsWith('Metadata/Items/')).toBe(true)
      expect(c.en).toBeTruthy()
      expect(c.x + c.l).toBeLessThanOrEqual(12 * 78)
      if (nomes[c.id]) expect(nomes[c.id]![0]).toBe(c.en)
    }
  })
  it('toda sub-aba de Aprimoramento tem casas e toda aba tem duas casas para o ajuste', () => {
    for (const a of layout.abas) for (const s of a.subs ?? [{ id: undefined }]) {
      const casas = casasDa(a, s.id)
      expect(casas.length).toBeGreaterThan(0)
      const [p, q] = casasDoAjuste(casas)!
      expect(Math.abs(meio(p).x - meio(q).x)).toBeGreaterThan(150)
      expect(Math.abs(meio(p).y - meio(q).y)).toBeGreaterThan(150)
    }
  })
})

describe('18a: ajuste por dois pontos', () => {
  const [a, b] = casasDoAjuste(moeda.casas)!
  it('acha a origem e a escala; mão torta em 4 px não tira o preço da casa', () => {
    const r = calcularAjuste(a, naTela(meio(a)), b, naTela(meio(b)), JANELA)
    expect(r).toMatchObject({ k: expect.closeTo(K, 6), ox: expect.closeTo(OX, 6), oy: expect.closeTo(OY, 6) })
    const pa = naTela(meio(a)), pb = naTela(meio(b))
    const t = calcularAjuste(a, { x: pa.x - 4, y: pa.y + 4 }, b, { x: pb.x + 4, y: pb.y - 4 }, JANELA)
    if ('erro' in t) throw new Error(t.erro)
    for (const c of moeda.casas) expect(Math.abs(t.ox + c.x * t.k - (OX + c.x * K))).toBeLessThan(8)
  })
  it('recusa pontos que não batem com a aba', () => {
    expect(calcularAjuste(a, { x: 100, y: 100 }, b, { x: 110, y: 700 }, JANELA)).toHaveProperty('erro')
    expect(calcularAjuste(a, naTela(meio(b)), b, naTela(meio(a)), JANELA)).toHaveProperty('erro')
  })
})

describe('18a: preço da casa', () => {
  const t = (media: number) => ({ media, faixa: [media, media] as [number, number], volumeItem: 1, volumeRef: 1 })
  const p = (taxas: object) => ({ id: 'x', nomeEn: 'x', taxas })
  it('divino a partir de 1 div, senão exaltado, caos, divino; sem par direto = traço', () => {
    expect(precoDaCasa(p({ divine: t(2.5), exalted: t(500) }))).toEqual({ texto: '2,5 div', moeda: 'divine' })
    expect(precoDaCasa(p({ divine: t(0.03), exalted: t(7.7) }))).toEqual({ texto: '7,7 ex', moeda: 'exalted' })
    expect(precoDaCasa(p({ divine: t(0.03), chaos: t(4) }))).toEqual({ texto: '4 chaos', moeda: 'chaos' })
    expect(precoDaCasa(p({ divine: t(0.03) }))).toEqual({ texto: '0,03 div', moeda: 'divine' })
    expect(precoDaCasa(undefined)).toEqual({ texto: '—' })
  })
  it('usa o preço do item da casa, pelo código', () => {
    const aj = { ox: OX, oy: OY, k: K, ...JANELA }
    const div = casasNaTela(moeda.casas, aj, tab, false).find((c) => c.nome === 'Divine Orb')!
    expect(div.texto).toBe(precoDaCasa(tab.itens.find((i) => i.id === REF.divine)).texto)
    expect(div.moeda).toBe('exalted')
    expect(casasNaTela(moeda.casas, aj, undefined, false).every((c) => c.texto === '—')).toBe(true)
  })
})

describe('18a: tecla, ajuste e memória', () => {
  const montar = (arquivo = join(mkdtempSync(join(tmpdir(), 'bau-')), 'bau.json')) => {
    const env: BauPayload[] = []
    const e = { mouse: { x: 0, y: 0 }, janela: { ...JANELA } }
    const bau = new Bau({ layout, arquivo, janela: () => e.janela, mouse: () => e.mouse, tabela: async () => ({ tab }), tecla: () => 'F7', pt: () => false, enviar: (p) => env.push(p), log: () => undefined })
    return { bau, e, arquivo, ultimo: () => env.at(-1)! }
  }
  it('pede o ajuste na primeira vez, mostra os preços, esconde, e lembra ao abrir de novo', async () => {
    const m = montar()
    await m.bau.tecla()
    expect(m.ultimo()).toMatchObject({ visivel: true, casas: [], ajuste: { passo: 1, tecla: 'F7' } })
    const [a, b] = casasDoAjuste(moeda.casas)!
    m.e.mouse = naTela(meio(a)); await m.bau.tecla()
    expect(m.ultimo().ajuste).toMatchObject({ passo: 2, casa: b.en })
    m.e.mouse = naTela(meio(b)); await m.bau.tecla()
    expect(m.ultimo().ajuste).toBeUndefined()
    expect(m.ultimo().casas).toHaveLength(moeda.casas.length)
    await m.bau.tecla()
    expect(m.ultimo().visivel).toBe(false)

    const n = montar(m.arquivo)
    await n.bau.tecla()
    expect(n.ultimo().casas).toHaveLength(moeda.casas.length)
    // outra aba usa a mesma posição, com aviso; janela de outro tamanho pede ajuste novo
    n.bau.escolher('SocketableStash', 'Idols')
    expect(n.ultimo()).toMatchObject({ aba: 'SocketableStash', sub: 'Idols', aviso: expect.stringContaining('Ajustar posição') })
    expect(n.ultimo().casas.length).toBeGreaterThan(0)
    n.e.janela = { larg: 2560, alt: 1440 }
    n.bau.escolher('CurrencyStash')
    expect(n.ultimo()).toMatchObject({ casas: [], ajuste: { passo: 1 } })
  })
  it('pontos errados: avisa e recomeça', async () => {
    const m = montar()
    await m.bau.tecla(); await m.bau.tecla(); await m.bau.tecla()
    expect(m.ultimo()).toMatchObject({ casas: [], ajuste: { passo: 1 }, aviso: expect.stringContaining('não batem') })
  })
  it('atalho: F7 por padrão; repetido fica desligado', () => {
    expect(sanitize({ ...DEFAULT_SETTINGS }).bauKey?.code).toBe('F7')
    expect(sanitize({ ...DEFAULT_SETTINGS, bauKey: DEFAULT_SETTINGS.panelKey }).bauKey).toBeNull()
  })
})
