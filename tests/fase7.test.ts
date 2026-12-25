// Fase 7: avaliação da bolsa item a item. A decisão (sem motor) e a base para craft no PoB (motor de verdade).
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { CompraAlvo } from '../src/main/precos/CompraAlvo'
import { ItemEvaluator } from '../src/main/item/ItemEvaluator'
import { parseCtrlC } from '../src/main/item/ctrlc'
import { BolsaSessao } from '../src/main/item/BolsaSessao'
import { agruparBolsa, baseLimpa, converter, dadosDaBase, decidirDestino, foraDeBase, julgarBase, naoIdentificado, precoTipico, type EntradaBolsa, type MinimoVenda, type ModAlvo } from '@shared/bolsa'
import type { SlotEvaluation } from '@shared/evaluate'
import { REF, type CambioTabela } from '@shared/cambio'
import type { Anuncio } from '@shared/tradeLink'
import type { AppSettings } from '@shared/ipc'

const MIN: MinimoVenda = { valor: 1, moeda: 'exalted' }
const cambio: CambioTabela = { liga: 'L', horaIni: 0, itens: [{ id: REF.divine, nomeEn: 'Divine Orb', taxas: { exalted: { media: 200, faixa: [190, 210], volumeItem: 1, volumeRef: 200 } } }] }
const slot = (o: { nota: number; verdict: SlotEvaluation['verdict']; canUse?: boolean; nome?: string; seal?: string[] }): SlotEvaluation => ({
  slot: 'Helmet', current: { name: o.nome ?? 'Velho, Twig Circlet' }, dps: { key: 'CombinedDPS', before: 100 }, life: { key: 'Life' }, es: { key: 'EnergyShield' },
  extras: [], resists: [], breaks: [], usability: { canUse: o.canUse ?? true, levelReq: 40, levelsToGo: o.canUse === false ? 5 : 0, missingAttrs: [] },
  verdict: o.verdict, seal: o.seal ?? ['x'], changes: [], skills: [], nota: { valor: o.nota, dano: o.nota, pesos: { dano: 1, defesa: 0 }, usados: { dano: 1, defesa: 0 } }
}) as unknown as SlotEvaluation
const preco = (...a: Anuncio[]): EntradaBolsa['preco'] => ({ estado: 'ok', resultado: { ok: true, total: a.length, anuncios: a } })
const ex = (valor: number): Anuncio => ({ valor, moeda: 'exalted' })
const item = (o: Partial<EntradaBolsa> = {}): EntradaBolsa => ({
  key: 'k', nome: 'Novo', identificado: true, slots: [slot({ nota: -5, verdict: 'pior' })], linhasSemDado: 0,
  alvo: { estado: 'ok', nome: 'guia', nota: -3 }, base: { estado: 'ok', boa: false, motivo: 'raro' }, preco: preco(ex(0.2), ex(0.3)), ...o
})
const destino = (o?: Partial<EntradaBolsa>) => decidirDestino(item(o), MIN, cambio)

describe('fase 7: o destino', () => {
  it('upgrade: agora, quando puder usar, e na referência; o que quebra a referência não conta', () => {
    expect(destino({ slots: [slot({ nota: 8, verdict: 'melhor' })] })).toMatchObject({ destino: 'upgrade', equipar: { slot: 'Helmet', nota: 8 } })
    expect(destino({ slots: [slot({ nota: 8, verdict: 'melhor', canUse: false })] }).motivos.join()).toContain('faltam 5')
    expect(destino({ alvo: { estado: 'ok', nome: 'guia', nota: 4 } })).toMatchObject({ destino: 'upgrade' })
    expect(destino({ alvo: { estado: 'ok', nome: 'guia', nota: 4, quebra: 'falta 10 de Força' } }).destino).toBe('lixo')
    expect(destino({ alvo: { estado: 'ok', nome: 'guia', nota: 0.2 } }).destino).toBe('lixo')
  })
  it('base antes de vender; vender a partir do mínimo; abaixo dele, jogar fora', () => {
    expect(destino({ base: { estado: 'ok', boa: true, motivo: 'b' }, preco: preco(ex(50)) }).destino).toBe('base')
    expect(destino({ preco: preco(ex(1), ex(5), ex(9)) })).toMatchObject({ destino: 'vender', preco: 5, moeda: 'exalted' })
    expect(destino()).toMatchObject({ destino: 'lixo', preco: 0.25 })
  })
  it('jogar fora só com todas as respostas: faltou uma, sem dado com o motivo', () => {
    const sem = (o: Partial<EntradaBolsa>, txt: RegExp) => { const r = destino(o); expect(r.destino).toBe('sem-dado'); expect(r.motivos.join(' ')).toMatch(txt) }
    sem({ linhasSemDado: 2 }, /2 linha/)
    sem({ slots: undefined, erroAvaliacao: 'base sem par' }, /base sem par/)
    sem({ alvo: { estado: 'sem-dado', motivo: 'motor' } }, /motor/)
    sem({ base: { estado: 'sem-dado', motivo: 'sem nível' } }, /sem nível/)
    sem({ semMods: true, preco: preco(ex(0.1)) }, /não trouxe os mods/)
    sem({ identificado: false, slots: [slot({ nota: 8, verdict: 'melhor' })] }, /identifique/)
    sem({ nome: 'Novo', slots: [slot({ nota: 0, verdict: 'igual', nome: 'Novo, Twig Circlet', seal: ['sem mudança'] })] }, /você usa/)
    // sem comparação com a build, mas com preço bom: vender continua valendo
    expect(destino({ slots: undefined, erroAvaliacao: 'x', preco: preco(ex(9)) }).destino).toBe('vender')
  })
  it('faltou só o preço: "não é upgrade", sem desmentir o selo PIOR; faltou mais, sem dado com os dois motivos', () => {
    const np = (o: Partial<EntradaBolsa>, txt: RegExp) => { const r = destino(o); expect(r.destino).toBe('sem-preco'); expect(r.motivos.join(' ')).toMatch(txt) }
    np({ preco: { estado: 'desligado' } }, /ligue.*nota/)
    np({ preco: { estado: 'sem-dado', motivo: 'limite' } }, /limite/)
    np({ preco: preco() }, /nenhum item parecido/)
    np({ preco: preco({ valor: 3, moeda: 'alch' }) }, /moeda sem par/)
    np({ modsForaDaBusca: 1 }, /fora da busca/)
    const r = destino({ preco: { estado: 'desligado' }, linhasSemDado: 2 })
    expect(r.destino).toBe('sem-dado')
    expect(r.motivos.join(' ')).toMatch(/2 linha.*sem preço: ligue/)
  })
  it('enquanto a resposta não chega, pendente; sem referência não trava a decisão', () => {
    expect(destino({ alvo: { estado: 'pendente' } }).destino).toBe('pendente')
    expect(destino({ base: { estado: 'pendente' } }).destino).toBe('pendente')
    expect(destino({ preco: { estado: 'pendente' } }).destino).toBe('pendente')
    expect(destino({ alvo: { estado: 'sem-referencia' } }).destino).toBe('lixo')
  })
  it('preço: mediana dos pedidos que o câmbio converte (uma isca barata não decide)', () => {
    expect(converter(2, 'divine', 'exalted', cambio)).toBe(400)
    expect(converter(2, 'chaos', 'exalted', cambio)).toBeUndefined()
    expect(precoTipico({ ok: true, anuncios: [ex(0.1), ex(10), { valor: 1, moeda: 'divine' }, { valor: 1, moeda: 'alch' }] }, 'exalted', cambio)).toBe(10)
  })
  it('não identificado nos dois idiomas; item comum não', () => {
    expect(naoIdentificado('Item Class: Rings\n--------\nUnidentified\n')).toBe(true)
    expect(naoIdentificado(readFileSync(resolve(__dirname, 'fixtures/ctrlc-en/03-magico-anel.txt'), 'utf8'))).toBe(false)
  })
})

describe('fase 7: a lista', () => {
  it('agrupa por destino, soma a venda e aponta o melhor upgrade do lugar; tirar e limpar', () => {
    const s = new BolsaSessao({ minimo: () => MIN, cambio: () => cambio, mudou: () => undefined })
    s.por(item({ key: 'a', nome: 'A', slots: [slot({ nota: 3, verdict: 'melhor' })] }))
    s.por(item({ key: 'b', nome: 'B', slots: [slot({ nota: 9, verdict: 'melhor' })] }))
    s.por(item({ key: 'c', nome: 'C', preco: preco(ex(4)) }))
    s.por(item({ key: 'd', nome: 'D', preco: preco(ex(6)) }))
    s.por(item({ key: 'e', nome: 'E', preco: { estado: 'pendente' } }))
    s.atualizar('e', { preco: preco(ex(0.1)) })
    s.atualizar('nao-existe', { preco: preco(ex(1)) })
    const g = s.grupos()
    expect(g.map((x) => [x.destino, x.itens.map((i) => i.nome).join('')])).toEqual([['upgrade', 'BA'], ['vender', 'DC'], ['lixo', 'E']])
    expect(g[0]!.itens[1]!.motivos.join()).toContain('B é melhor')
    expect(g[1]!.total).toBe('≈ 10 ex')
    s.tirar(['a']); expect(s.chaves()).not.toContain('a')
    for (let i = 0; i < 70; i++) s.por(item({ key: `n${i}` }))
    expect(s.chaves()).toHaveLength(60)
    s.limpar(); expect(agruparBolsa(s.lista())).toEqual([])
  })
})

describe('fase 7: Ctrl+C simples (sem os cabeçalhos do modo avançado)', () => {
  const ev = new ItemEvaluator({} as EngineProcess, resolve(__dirname, '../data/trade2'))
  const ler = (f: string) => readFileSync(resolve(__dirname, 'fixtures', f), 'utf8')
  const parsed = (t: string) => parseCtrlC(t, ev.dict)
  const explicitos = (t: string) => parsed(t).lines.filter((l) => l.kind === 'explicit').map((l) => l.pt)
  it('os mods de um raro real entram; implícito e skill não viram explícitos', () => {
    expect(explicitos(ler('ctrlc-en-pob/raro-lanca.txt'))).toEqual(['Adds 39 to 62 Fire Damage', 'Adds 9 to 14 Cold Damage', '+2.7% to Critical Hit Chance', '16% increased Attack Speed', '+22 to Dexterity'])
  })
  it.each(['ctrlc-en/02-raro-elmo.txt', 'ctrlc-en/04-raro-peitoral.txt', 'ctrlc-en/06-raro-luvas.txt', 'ctrlc-ptbr/02-raro-elmo.txt', 'ctrlc-ptbr/08-raro-anel.txt'])('%s sem os cabeçalhos: os mesmos explícitos do modo avançado', (f) => {
    const t = ler(f)
    // no simples o implícito vem marcado; aqui sai junto com o cabeçalho dele para sobrar só o que é explícito
    const simples = t.replace(/\{ (?:Implicit Modifier|Modificador Implícito)[^\n]*\n[^\n]*\n/g, '').split('\n').filter((l) => !l.startsWith('{')).join('\n')
    expect(explicitos(simples)).toEqual(explicitos(t))
  })
  it('texto solto (história do único, ajuda do frasco) não vira mod', () => {
    const t = 'Item Class: Rings\nRarity: Magic\nIron Ring\n--------\nItem Level: 80\n--------\nRight click to drink. Can only hold charges while in belt.\n--------\nUnidentified'
    expect(parsed(t).lines).toEqual([])
  })
})

describe('fase 7: guardar como base (a conta)', () => {
  const m = (tipo: ModAlvo['tipo'], nivel: number, ganho: number): ModAlvo => ({ linha: `${tipo}${nivel}`, tipo, nivel, ganho })
  const mods = [m('Prefix', 70, 5), m('Prefix', 60, 4), m('Prefix', 50, 3), m('Prefix', 81, 1), m('Suffix', 75, 2), m('Suffix', 82, 0)]
  it('lê a base do texto do PoB; raro, único e corrompido ficam de fora; runa não é da base', () => {
    const d = dadosDaBase('Rarity: MAGIC\nIron Ring\nItem Level: 4\nQuality: 0\nImplicits: 2\n{rune}+5 to Strength\nAdds 1 to 4 Physical Damage to Attacks\n+11 to Evasion Rating')!
    expect(d).toEqual({ raridade: 'MAGIC', base: 'Iron Ring', nivelItem: 4, corrompido: false, implicitos: ['Adds 1 to 4 Physical Damage to Attacks'] })
    expect(foraDeBase(d)).toBeUndefined()
    expect(foraDeBase({ ...d, raridade: 'RARE' })).toMatch(/raro/)
    expect(foraDeBase({ ...d, corrompido: true })).toMatch(/corrompido/)
    expect(baseLimpa(d.base, d.implicitos)).not.toContain('Evasion')
  })
  it('nível do item: precisa deixar nascer os 3 + 3 que mais rendem (o 4º prefixo e o mod sem ganho não contam)', () => {
    const j = (nivelItem: number | undefined, o = {}) => julgarBase({ base: 'X', baseRef: 'X', refNome: 'o guia', nivelItem, mods, teto: 90, ...o })
    expect(j(75)).toMatchObject({ estado: 'ok', boa: true })
    expect(j(74)).toMatchObject({ estado: 'ok', boa: false, motivo: expect.stringContaining('precisa de 75') })
    expect(j(undefined).estado).toBe('sem-dado')
    expect(j(80, { base: 'Y', difBase: -2 })).toMatchObject({ boa: false })
    expect(j(80, { base: 'Y', difBase: 1 })).toMatchObject({ boa: true })
    expect(j(80, { base: 'Y' }).estado).toBe('sem-dado')
    expect(j(80, { mods: [] }).estado).toBe('sem-dado')
  })
})

describe.skipIf(!hasTestEngine())('fase 7: guardar como base (motor)', () => {
  let principal: EngineProcess
  let c: CompraAlvo
  const xml = (n: string) => readFileSync(resolve(__dirname, `fixtures/${n}.xml`), 'utf8')
  beforeAll(async () => {
    principal = new EngineProcess(testEnginePaths(), 600000)
    await principal.start()
    await principal.request('load_xml', { xml: xml('build-b') })
    const st = { notaObjetivo: 'equilibrio', notaPesoDano: 50, notaFoco: 'CombinedDPS', notaDefesa: 'golpes', enemyType: null, conditionsAuto: false, conditionsHonest: false, gameTerms: 'en' } as unknown as AppSettings
    c = new CompraAlvo({
      paths: () => testEnginePaths(), principal: () => principal, referencia: () => ({ xml: xml('build-a'), nome: 'A' }), settings: () => st, condicoes: async () => undefined,
      trade: () => { throw new Error('a base não consulta o trade') }, cambio: () => undefined, liga: () => 'L', progresso: () => undefined, log: () => undefined
    })
  }, 600000)
  afterAll(() => { c?.fechar(); principal?.stop() })

  it('a base que a referência usa: boa no nível de item alto, não no baixo; e a referência volta como era', async () => {
    const w = new EngineProcess(testEnginePaths(), 600000)
    await w.start()
    await w.request('load_xml', { xml: xml('build-a') })
    const eq = (await w.request('equipped', {})).map((e) => ({ slot: e.slot, d: e.raw ? dadosDaBase(e.raw) : undefined }))
    w.stop()
    const alvo = eq.find((e) => ['Helmet', 'Gloves', 'Boots', 'Body Armour', 'Belt', 'Amulet'].includes(e.slot) && e.d?.raridade === 'RARE')!
    const branco = (nivel: number) => `Rarity: NORMAL\n${alvo.d!.base}\nItem Level: ${nivel}\nQuality: 0\nImplicits: ${alvo.d!.implicitos.length}\n${alvo.d!.implicitos.join('\n')}`
    const teste = `Rarity: RARE\nTeste\n${alvo.d!.base}\nQuality: 0\nImplicits: 0\n+50 to maximum Life`
    const antes = await c.notaNoAlvo(teste)

    const alta = await c.baseBoa(branco(100))

    const baixa = await c.baseBoa(branco(1))

    expect(alta).toMatchObject({ estado: 'ok', boa: true })
    expect(baixa).toMatchObject({ estado: 'ok', boa: false, motivo: expect.stringContaining('nível de item 1') })
    expect(await c.notaNoAlvo(teste)).toEqual(antes)
    const fraca = await c.baseBoa('Rarity: NORMAL\nTwig Circlet\nItem Level: 100\nQuality: 0\nImplicits: 0')
    expect(fraca).toMatchObject({ boa: false })
  }, 600000)
})
