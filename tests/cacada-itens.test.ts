import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { FiltroLoot } from '../src/main/build/FiltroLoot'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { ctrlcLang, parseCtrlC, toPobRaw, type ParsedItem } from '../src/main/item/ctrlc'
import { ItemEvaluator } from '../src/main/item/ItemEvaluator'
import { TradeApi } from '../src/main/precos/TradeApi'
import { dadosDaBase, foraDeBase, naoIdentificado } from '../src/shared/bolsa'
import { Craft, filtrosPronto, lerItem, type CraftDados } from '../src/shared/craft'
import dadosFiltro from '../src/shared/data/filtro-loot.json'
import { testEnginePaths } from './enginePaths'

// Erros achados na caçada de 25/12 (itens, preços, craft e filtro). Os rótulos em pt e en vêm da tabela ClientStrings
// do jogo (patch 1.0.1.2.2); os itens foram montados com eles e com mods que existem na base.

const engine = new EngineProcess(testEnginePaths())
const ev = new ItemEvaluator(engine, resolve('data/trade2'))
ev.liga = 'L'
beforeAll(async () => { await engine.request('load_xml', { xml: readFileSync('tests/fixtures/build-a.xml', 'utf8') }) })
afterAll(() => engine.stop())

const S = '--------\n'
type Interno = { dict: Parameters<typeof parseCtrlC>[1]; bases: Parameters<typeof parseCtrlC>[2]; basesEn: Parameters<typeof parseCtrlC>[2] }
const ler = (t: string): ParsedItem => { const i = ev as unknown as Interno; return parseCtrlC(t, i.dict, ctrlcLang(t) === 'en' ? i.basesEn : i.bases) }
const linhas = (t: string) => ler(t).lines.map((l) => `${l.kind}|${l.status}|${l.en ?? l.pt}`)
const anel = (corpo: string, fim = '') => `Item Class: Rings\nRarity: Rare\nDoom Loop\nRuby Ring\n${S}Item Level: 80\n${S}${corpo}${fim}`
const anelPt = (corpo: string, fim = '') => `Classe do Item: Anéis\nRaridade: Raro\nVolta Fria\nAnel de Ferro\n${S}Nível do Item: 80\n${S}${corpo}${fim}`

describe('leitura do item', () => {
  it('mods criados, rompidos, profanados e a unção não somem (en)', () => {
    const t = anel('{ Crafted Prefix Modifier "Healthy" (Tier: 9) — Life }\n+27(20-29) to maximum Life\n{ Fractured Suffix Modifier "a" (Tier: 1) }\n+18(16-20)% to Cold Resistance\n{ Desecrated Suffix Modifier "b" (Tier: 1) }\n+17(16-20)% to Lightning Resistance\n')
    expect(linhas(t)).toEqual(['explicit|traduzida|+27 to maximum Life', 'explicit|traduzida|+18% to Cold Resistance', 'explicit|traduzida|+17% to Lightning Resistance'])
    expect(ler(t).lines.map((l) => l.marcas)).toEqual([['crafted'], ['fractured'], ['desecrated']])
    expect(linhas(anel('{ Enhancement }\nAllocates Heavy Buffer\n'))[0]).toContain('Allocates Heavy Buffer')
  })
  it('os mesmos mods no cliente em português', () => {
    const t = anelPt('{ Criou Modificador de Prefixo "x" (Nível: 1) — Vida }\n+30(25-30) de vida máxima\n{ Rompido: Modificador de Sufixo "y" (Nível: 1) }\n+18(16-20)% à resistência a dano de frio\n{ Profanado: Modificador de Sufixo "z" (Nível: 1) }\n+18(16-20)% à resistência a dano de fogo\n', `${S}Corrompido Duas Vezes\n`)
    expect(ler(t).lines.map((l) => [l.en, l.marcas?.[0]])).toEqual([['+30 to maximum Life', 'crafted'], ['+18% to Cold Resistance', 'fractured'], ['+18% to Fire Resistance', 'desecrated']])
    expect(ler(t).corrupted).toBe(true)
  })
  it('cópia simples em português: implícito e mod criado entram', () => {
    const l = linhas(anelPt(`+10% à resistência a dano de fogo (implicit)\n${S}+30 de vida máxima\n+18% à resistência a dano de frio (crafted)\n`))
    expect(l).toEqual(['implicit|traduzida|+10% to Fire Resistance', 'explicit|traduzida|+30 to maximum Life', 'explicit|traduzida|+18% to Cold Resistance'])
  })
  it('o aumento do cabeçalho (catalisador) entra na conta do PoB', async () => {
    const vida = async (aumento: string) => {
      const r = await engine.request('compare', { raw: toPobRaw(ler(anel(`{ Prefix Modifier "Healthy" (Tier: 9) — Life${aumento} }\n+25(20-29) to maximum Life\n`))).raw })
      return JSON.stringify(r)
    }
    const com = toPobRaw(ler(anel('{ Prefix Modifier "Healthy" (Tier: 9) — Life — 20% Increased }\n+25(20-29) to maximum Life\n'))).raw
    expect(com).toContain('{corruptedRange:1.2}+25 to maximum Life')
    expect(await vida(' — 20% Increased')).not.toBe(await vida(''))
  })
  it('sem identificar: reconhecido nos dois idiomas, sem comparação nem busca', async () => {
    for (const t of [`Item Class: Body Armours\nRarity: Rare\nSuperior Hermit Garb\n${S}Item Level: 80\n${S}Unidentified\n`, `Classe do Item: Anéis\nRaridade: Raro\nAnel de Ferro\n${S}Nível do Item: 80\n${S}Sem Identificação\n`]) {
      expect(naoIdentificado(t)).toBe(true)
      const r = await ev.evaluateText(t)
      expect([r.ok, r.trade]).toEqual([false, undefined])
      expect(r.error).toMatch(/não identificado/)
    }
  })
  it('base com qualidade ou excepcional: o nome da base sai limpo', () => {
    const b = (t: string) => ler(t).baseEn
    expect(b(`Item Class: Body Armours\nRarity: Normal\nSuperior Hermit Garb\n${S}Item Level: 80\n`)).toBe('Hermit Garb')
    expect(b(`Item Class: Body Armours\nRarity: Normal\nExceptional Hermit Garb\n${S}Item Level: 80\n`)).toBe('Hermit Garb')
    expect(b(`Classe do Item: Anéis\nRaridade: Normal\nAnel de Ferro de Qualidade Superior\n${S}Nível do Item: 80\n`)).toBe('Iron Ring')
  })
  it('espelhado, santificado e corrompido duas vezes não viram base para craft', () => {
    for (const [fim, travado] of [['Mirrored', 'Mirrored'], ['Sanctified', 'Sanctified']] as const) {
      const p = ler(anel('+27 to maximum Life\n', `${S}${fim}\n`))
      expect([p.travado, p.lines.length]).toEqual([travado, 1])
      expect(foraDeBase(dadosDaBase(toPobRaw(p).raw.replace('Rarity: RARE', 'Rarity: MAGIC')))).toMatch(/espelhado|santificado/)
    }
    expect(ler(anel('+27 to maximum Life\n', `${S}Twice Corrupted\n`)).corrupted).toBe(true)
  })
  it('texto que não é item é marcado (não entra na bolsa); item que o app não lê continua sendo item', async () => {
    expect(await ev.evaluateText('lista de compras: leite, pão')).toMatchObject({ ok: false, naoEItem: true })
    expect((await ev.evaluateText(`Item Class: Rings\nRarity: Rare\nDoom Loop\nBase Que Não Existe\n${S}Item Level: 80\n`)).naoEItem).toBeFalsy()
  })
  it('escudo em português: a skill concedida não conta como linha sem dado', () => {
    const p = ler(`Classe do Item: Broquéis\nRaridade: Normal\nBroquel de Madeira\n${S}Nível do Item: 80\n${S}Concede Habilidade: Erguer Escudo\n`)
    expect(p.lines.filter((l) => l.status !== 'traduzida')).toEqual([])
  })
  it('bases de mesmo nome: o PoB recebe os atributos e os números da arma e pega a certa', async () => {
    const espada = (dano: string, crit: string) => `Item Class: One Hand Swords\nRarity: Normal\nRuneforged Shortsword\n${S}Physical Damage: ${dano}\nCritical Hit Chance: ${crit}%\nAttacks per Second: 1.55\n${S}Requires: Level 48, 40 Str, 55 Dex\n${S}Item Level: 80\n`
    for (const t of [espada('74-110', '5.00'), espada('47-71', '8.00')]) expect((await ev.evaluateText(t)).mismatches).toEqual([])
    const malha = (req: string, props: string) => `Item Class: Body Armours\nRarity: Normal\nRuneforged Grasping Mail\n${S}${props}${S}Requires: Level 65, ${req}\n${S}Item Level: 80\n`
    for (const t of [malha('61 Str, 61 Dex', 'Armour: 232\nEvasion Rating: 211\n'), malha('61 Dex, 61 Int', 'Evasion Rating: 211\nEnergy Shield: 64\n')]) expect((await ev.evaluateText(t)).mismatches).toEqual([])
  })
})

describe('trade', () => {
  const filtros = (t: string) => ev.buscaDoTexto(t)!
  it('luva: precisão global, e não a da arma', () => {
    const arq = ['ctrlc-en', 'ctrlc-ptbr'].flatMap((d) => readdirSync(`tests/fixtures/${d}`).filter((f) => f.endsWith('.txt')).map((f) => readFileSync(`tests/fixtures/${d}/${f}`, 'utf8')))
    const luvas = arq.filter((t) => /^(?:Item Class: Gloves|Classe do Item: Luvas)/m.test(t)).flatMap((t) => filtros(t).busca.filtros.map((f) => f.id))
    expect(luvas).toContain('explicit.stat_803737631')
    expect(luvas).not.toContain('explicit.stat_691932474')
  })
  it('criado, rompido e profanado procuram no grupo próprio do site', () => {
    const f = filtros(anel('{ Crafted Prefix Modifier "Healthy" (Tier: 9) }\n+27(20-29) to maximum Life\n{ Fractured Suffix Modifier "a" (Tier: 1) }\n+18(16-20)% to Cold Resistance\n{ Desecrated Suffix Modifier "b" (Tier: 1) }\n+17(16-20)% to Lightning Resistance\n')).busca.filtros
    expect(f.map((x) => x.id.split('.')[0])).toEqual(['crafted', 'fractured', 'desecrated'])
  })
  it('item copiado com outra consulta em andamento espera a vez', async () => {
    let juntas = 0, pico = 0
    const f = (async (u: string) => {
      pico = Math.max(pico, ++juntas); await new Promise((r) => setTimeout(r, 5)); juntas--
      return new Response(JSON.stringify(String(u).includes('/search/') ? { id: 'A', result: ['a'], total: 1 } : { result: [{ listing: { price: { amount: 1, currency: 'exalted' } } }] }))
    }) as unknown as typeof fetch
    const api = new TradeApi('t', f)
    const b = filtros(anel('+27 to maximum Life\n')).busca
    const r = await Promise.all([api.consultar(b), api.consultar(b), api.consultar(b)])
    expect(r.map((x) => x.ok)).toEqual([true, true, true])
    expect(pico).toBe(1)
  })
})

describe('craft e câmbio', () => {
  const c = new Craft(JSON.parse(readFileSync('data/craft/craft.json', 'utf8')) as CraftDados)
  const textos = new Map((JSON.parse(readFileSync('data/trade2/stats-en.json', 'utf8')) as { result: { entries: { id: string; text: string }[] }[] }).result.flatMap((g) => g.entries.map((e) => [e.id, e.text] as const)))
  const minimo = (padrao: RegExp) => { const m = c.dados.mods.find((x) => x.h.some(([h, l]) => padrao.test(l) && textos.has(`explicit.stat_${h}`)))!; return filtrosPronto(c, { base: 'Ruby Ring', ilvl: 80, mods: [m.id] }, textos).filtros.find((f) => padrao.test(f.texto))! }
  it('item pronto: número fixo vira o mínimo, dois números viram a média', () => {
    const fixo = minimo(/^\+[2-9] to Level of all Spell Skills$/)
    expect(fixo.min).toBe(Number(/\d+/.exec(fixo.texto)![0]))
    const dois = minimo(/^\(\d+-\d+\) to \(\d+-\d+\) Physical Thorns damage$/)
    const n = [...dois.texto.matchAll(/\((\d+)-/g)].map((m) => Number(m[1]))
    expect(dois.min).toBe((n[0]! + n[1]!) / 2)
  })
  it('lerItem: qualidade no nome e corrompido duas vezes', () => {
    const e = lerItem(c, `Item Class: Rings\nRarity: Normal\nSuperior Ruby Ring\n${S}Item Level: 80\n${S}Twice Corrupted\n`)!
    expect([e.base?.n[0], !!e.travado]).toEqual(['Ruby Ring', true])
  })
  it('todo item das abas do baú tem nome na tabela do câmbio', () => {
    const nomes = (JSON.parse(readFileSync('data/cambio/nomes.json', 'utf8')) as { itens: Record<string, unknown> }).itens
    const abas = (JSON.parse(readFileSync('data/bau/layout.json', 'utf8')) as { abas: { casas: { id: string; en: string }[] }[] }).abas
    expect(abas.flatMap((a) => a.casas).filter((x) => !nomes[x.id]).map((x) => x.en)).toEqual([])
  })
})

describe('filtro de loot', () => {
  it('a classe da segunda arma não é escondida', async () => {
    const e = new EngineProcess(testEnginePaths())
    await e.request('load_xml', { xml: readFileSync('tests/fixtures/build-b.xml', 'utf8') })
    try {
      const itens = await e.request('equipped', { troca: true })
      expect(JSON.stringify(itens)).toContain('Swap')
      const f = new FiltroLoot({ motor: async (xml, name) => { const w = new EngineProcess(testEnginePaths()); await w.request('load_xml', { xml, name }); return w }, principal: () => e, referencia: () => undefined, settings: () => ({}) as never, dados: () => dadosFiltro as never, progresso: () => undefined, log: () => undefined })
      const r = await f.gerar({ de: 'minha', mods: false, minMods: 2, esconder: 'raros' })
      const escondidos = r.texto.split(/\n(?=Show|Hide)/).filter((b) => b.startsWith('Hide')).join('\n')
      expect(escondidos).not.toContain('"Bows"')
    } finally { e.stop() }
  })
})
