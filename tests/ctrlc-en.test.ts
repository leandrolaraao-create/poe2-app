// Cliente do jogo em inglês (padrão desde 17/12/2026): leitura do Ctrl+C e nomes na tela.
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ModDictionary } from '../src/main/item/modDictionary'
import { crossCheck, ctrlcLang, parseCtrlC, toPobRaw } from '../src/main/item/ctrlc'
import { loadBaseResolverEn } from '../src/main/item/baseNames'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { gameTermsLang, setGameTermsLang } from '@shared/gameTerms'
import { gemPt } from '@shared/gemNames'
import { nodePt } from '@shared/nodeNames'

const root = resolve(__dirname, '..')
const d = (f: string) => JSON.parse(readFileSync(resolve(root, 'data/trade2', f), 'utf8'))
const dict = new ModDictionary(d('stats-ptbr.json'), d('stats-en.json'))
const basesEn = loadBaseResolverEn(d('items-en.json'))
const pob = (f: string) => readFileSync(resolve(__dirname, 'fixtures/ctrlc-en-pob', f), 'utf8')

describe('termos do jogo: inglês é o padrão', () => {
  it('gemas, nós e textos de mod saem como no jogo em inglês, sem "(en)"', () => {
    setGameTermsLang(undefined)
    expect(gameTermsLang()).toBe('en')
    expect(gemPt('Contagion')).toBe('Contagion')
    expect(gemPt('Freezing Shards (en)')).toBe('Freezing Shards')
    // nó pequeno também tem nome (antes ficava sem dado por falta do nome em pt)
    expect(nodePt(1, 'Life')).toBe('Life')
    expect(dict.toPt('+30 to maximum Life')).toBe('+30 to maximum Life')
  })
  it('a opção português continua: nomes oficiais do cliente pt-BR', () => {
    setGameTermsLang('pt')
    expect(gemPt('Contagion')).toBe('Contágio')
    expect(dict.toPt('+30 to maximum Life')).toBe('+30 de vida máxima')
    setGameTermsLang('en')
  })
})

describe('Ctrl+C do cliente em inglês', () => {
  it('reconhece o idioma pela primeira linha', () => {
    expect(ctrlcLang(pob('raro-lanca.txt'))).toBe('en')
    expect(ctrlcLang('Classe do Item: Elmos\nRaridade: Raro')).toBe('pt')
    expect(ctrlcLang('qualquer coisa')).toBeUndefined()
  })
  it('item do teste do PoB: base, propriedades, exigências, implícito e skill concedida', () => {
    const p = parseCtrlC(pob('raro-lanca.txt'), dict, basesEn)
    expect(p.lang).toBe('en')
    expect(p.rarity).toBe('RARE')
    expect(p.name).toBe('Brood Edge')
    expect(p.baseEn).toBe('Jagged Spear')
    expect(p.itemLevel).toBe(76)
    expect(p.levelReq).toBe(59)
    expect(p.attrReq).toEqual({ str: 33, dex: 81 })
    expect(p.shown).toMatchObject({ physMin: 33, physMax: 61, critChance: 8.7, attackRate: 1.74 })
    expect(p.augmented).toEqual(['critChance', 'attackRate'])
    expect(p.lines).toEqual([
      { pt: 'Bleeding you inflict deals Damage 11% faster', en: 'Bleeding you inflict deals Damage 11% faster', status: 'traduzida', kind: 'implicit' },
      { pt: 'Grants Skill: Spear Throw', en: 'Grants Skill: Spear Throw', status: 'traduzida', kind: 'implicit' }
    ])
    expect(p.warnings).toEqual([])
  })
  // Modo avançado: o formato dos cabeçalhos segue o leitor do PoB ("{ Prefix Modifier "Nome" ... }").
  // Texto montado aqui; falta conferir com uma cópia real do jogo em inglês (tests/fixtures/ctrlc-en).
  it('modo avançado: mods pelo cabeçalho, sem faixas, sem dicionário', () => {
    const txt = [
      'Item Class: Rings', 'Rarity: Rare', 'Doom Loop', 'Ruby Ring', '--------',
      'Requires: Level 20', '--------', 'Item Level: 40', '--------',
      '{ Implicit Modifier — Elemental, Fire, Resistance }', '+25(20-30)% to Fire Resistance', '--------',
      '{ Prefix Modifier "Healthy" (Tier: 7) — Life }', '+32(30-39) to maximum Life',
      '{ Suffix Modifier "of the Kiln" (Tier: 5) — Elemental, Fire, Resistance }', '+18(16-20)% to Fire Resistance',
      '--------', 'Corrupted'
    ].join('\n')
    const p = parseCtrlC(txt, dict, basesEn)
    expect(p.advanced).toBe(true)
    expect(p.baseEn).toBe('Ruby Ring')
    expect(p.corrupted).toBe(true)
    expect(p.lines.map((l) => [l.kind, l.en])).toEqual([
      ['implicit', '+25% to Fire Resistance'],
      ['explicit', '+32 to maximum Life'],
      ['explicit', '+18% to Fire Resistance']
    ])
  })
  it('item mágico: acha a base em inglês dentro do nome', () => {
    expect(basesEn.findIn('Ultimate Life Flask of the Doctor')?.en).toBe('Ultimate Life Flask')
  })
})

describe.skipIf(!hasTestEngine())('Ctrl+C em inglês no motor do PoB', () => {
  const engine = new EngineProcess(testEnginePaths())
  beforeAll(async () => {
    await engine.request('load_xml', { xml: readFileSync(resolve(__dirname, 'fixtures/build-a.xml'), 'utf8') })
  })
  afterAll(() => engine.stop())
  // A besta foi copiada numa versão antiga do jogo (antes da 1.0): os números da base mudaram, então aqui só se confere
  // que o PoB aceita o texto montado. A conferência número a número fica para as amostras reais da 1.0.
  it('besta do teste do PoB: o PoB entende o item inteiro e acha o slot', async () => {
    const p = parseCtrlC(pob('raro-besta.txt'), dict, basesEn)
    expect(p.baseEn).toBe('Gemini Crossbow')
    const r = await engine.request('compare', { raw: toPobRaw(p).raw })
    expect(r.item.unsupportedLines).toEqual([])
    expect(r.slots.length).toBeGreaterThan(0)
    expect(crossCheck({ critChance: p.shown.critChance }, r.item.props)).toEqual([])
  })
})
