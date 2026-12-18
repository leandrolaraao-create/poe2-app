import { hasTestEngine, testEnginePaths } from './enginePaths'
const paths = testEnginePaths()
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ModDictionary } from '../src/main/item/modDictionary'
import { crossCheck, parseCtrlC, toPobRaw } from '../src/main/item/ctrlc'
import { buildBaseMap, loadBaseResolver } from '../src/main/item/baseNames'
import { EngineProcess } from '../src/main/engine/EngineProcess'

const root = resolve(__dirname, '..')
const d = (f: string) => JSON.parse(readFileSync(resolve(root, 'data/trade2', f), 'utf8'))
const dir = resolve(__dirname, 'fixtures/ctrlc-ptbr')
const dict = new ModDictionary(d('stats-ptbr.json'), d('stats-en.json'))
const bases = loadBaseResolver(d('items-ptbr.json'), d('items-en.json'))

describe('nomes de base pt -> inglês (lista de itens do trade)', () => {
  it('pareia por âncoras dos únicos e deixa sem tradução os trechos que não batem', () => {
    const { stats } = buildBaseMap(d('items-ptbr.json'), d('items-en.json'))
    // medido em 08/12/2026
    expect(stats.anchors).toBe(723) // listas 1.0 de 17/12/2026 (eram 674 na 0.5)
    expect(stats.pairedBetweenAnchors).toBe(1723) // listas de 18/12/2026 (+1 item); eram 1722 nas de 17/12
    expect(stats.unresolved).toBe(1072) // eram 937 na 0.5; a lista 1.0 tem 4.363 nomes pt e 4.380 en
  })
  it('acha a base dentro do nome de item mágico', () => {
    expect(bases.findIn('Frasco de Vida Gigantesco Vertiginoso do Médico')).toEqual({ pt: 'Frasco de Vida Gigantesco', en: 'Gargantuan Life Flask' })
  })
})

describe('base sem par em inglês', () => {
  it('nome de item mágico com base sem par devolve a base pt e os candidatos do trecho', () => {
    expect(bases.findIn('Besta Pintada Flamejante')).toEqual({ pt: 'Besta Pintada', en: undefined })
    expect(bases.candidates('Besta Pintada')).toContain('Painted Crossbow')
  })
})

// Reconstruído do print do Leandro (08/12/2026): só as linhas visíveis no print. O print é da 0.5.
// Na 1.0 (dados do PoB 868135a) nenhuma besta tem recarga 0,8: Varnished/Painted/Engraved têm 1,6 ataques/s e 0,6.
describe.skipIf(!hasTestEngine())('besta mágica do print: base reconhecida pelas propriedades', () => {
  const engine = new EngineProcess(paths)
  beforeAll(async () => {
    await engine.request('load_xml', { xml: readFileSync(resolve(__dirname, 'fixtures/build-a.xml'), 'utf8') })
  })
  afterAll(() => engine.stop())
  const besta = () => readFileSync(resolve(__dirname, 'fixtures/ctrlc-ptbr-print/14-magico-besta.txt'), 'utf8')
  /** o mesmo texto com a recarga que as bases da 1.0 têm */
  const besta10 = () => besta().replace('Tempo de Recarregamento: 0.80', 'Tempo de Recarregamento: 0.60')
  it('texto da 0.5 (recarga 0,8): nenhuma base da 1.0 bate -> sem dado, não chuta', async () => {
    const { resolveBaseByProps } = await import('../src/main/item/ItemEvaluator')
    const p = parseCtrlC(besta(), dict, bases)
    expect(p.basePt).toBe('Besta Pintada')
    expect(p.attrReq).toEqual({ str: 50, dex: 50 })
    expect(p.warnings).toEqual([])
    const r = await resolveBaseByProps(engine, p, bases.candidates('Besta Pintada'))
    expect(r.en).toBeUndefined()
    expect(r.why).toMatch(/0 bases possíveis/)
  })
  it('só com as linhas do print na 1.0: 3 bestas têm crítico 5%, 1,6 ataques/s e recarga 0,6 -> sem dado', async () => {
    const { resolveBaseByProps } = await import('../src/main/item/ItemEvaluator')
    const p = parseCtrlC(besta10(), dict, bases)
    const r = await resolveBaseByProps(engine, p, bases.candidates('Besta Pintada'))
    expect(r.en).toBeUndefined()
    expect(r.why).toMatch(/3 bases possíveis/)
  })
  it('com a linha de dano físico sem mod, só a Painted Crossbow sobra', async () => {
    // Linha de teste: valor de base da Painted Crossbow no PoB da 1.0 (28-73). O texto real do item ainda não chegou.
    const { resolveBaseByProps } = await import('../src/main/item/ItemEvaluator')
    const p = parseCtrlC(besta10().replace('Dano de Fogo:', 'Dano Físico: 28-73\nDano de Fogo:'), dict, bases)
    const r = await resolveBaseByProps(engine, p, bases.candidates('Besta Pintada'))
    expect(r).toEqual({ en: 'Painted Crossbow' })
  })
  it('sem propriedade limpa não escolhe nada', async () => {
    const { resolveBaseByProps } = await import('../src/main/item/ItemEvaluator')
    const text = readFileSync(resolve(__dirname, 'fixtures/ctrlc-ptbr-print/14-magico-besta.txt'), 'utf8')
      .replace(/^(Chance de Golpe Crítico|Ataques por Segundo|Tempo de Recarregamento): .*$/gm, '$& (augmented)')
    const p = parseCtrlC(text, dict, bases)
    const r = await resolveBaseByProps(engine, p, bases.candidates('Besta Pintada'))
    expect(r.en).toBeUndefined()
  })
})

describe.skipIf(!hasTestEngine())('13 itens reais no motor do PoB', () => {
  const engine = new EngineProcess(paths)
  beforeAll(async () => {
    await engine.request('load_xml', { xml: readFileSync(resolve(__dirname, 'fixtures/build-a.xml'), 'utf8') })
  })
  afterAll(() => engine.stop())

  const expected: Record<string, { base: string; slots: string[] }> = {
    '01-unico-maca.txt': { base: 'Spiked Club', slots: ['Weapon 1'] },
    '02-raro-elmo.txt': { base: 'Desert Circlet', slots: ['Helmet'] },
    '03-raro-cetro.txt': { base: 'Omen Sceptre', slots: ['Weapon 1', 'Weapon 2'] },
    '04-raro-peitoral.txt': { base: 'Altar Robe', slots: ['Body Armour'] },
    '05-raro-luvas.txt': { base: 'Intricate Gloves', slots: ['Gloves'] },
    '06-raro-botas.txt': { base: 'Adherent Leggings', slots: ['Boots'] },
    '07-raro-cinto.txt': { base: 'Plate Belt', slots: ['Belt'] },
    '08-raro-anel.txt': { base: 'Breach Ring', slots: ['Ring 1', 'Ring 2'] },
    '09-raro-anel-prismatico.txt': { base: 'Prismatic Ring', slots: ['Ring 1', 'Ring 2'] },
    '10-raro-amuleto.txt': { base: 'Crimson Amulet', slots: ['Amulet'] },
    '11-magico-frasco.txt': { base: 'Gargantuan Life Flask', slots: ['Flask 1'] },
    '12-magico-frasco-mana.txt': { base: 'Transcendent Mana Flask', slots: ['Flask 2'] },
    '13-magico-patua.txt': { base: 'Amethyst Charm', slots: ['Charm 1', 'Charm 2', 'Charm 3'] }
  }

  const diferencas05: Record<string, { prop: string; game: number; pob: number }[]> = {
    '01-unico-maca.txt': [{ prop: 'physMax', game: 59, pob: 60 }, { prop: 'attackRate', game: 1.77, pob: 1.71 }]
  }

  for (const f of readdirSync(dir)) {
    it(`${f}: base certa e armadura/ES/dano/espírito do PoB = o que o jogo mostra`, async () => {
      const p = parseCtrlC(readFileSync(resolve(dir, f), 'utf8'), dict, bases)
      expect(p.baseEn).toBe(expected[f]!.base)
      const r = await engine.request('compare', { raw: toPobRaw(p).raw })
      expect(r.slots.map((s) => s.slot)).toEqual(expected[f]!.slots)
      // 01-unico-maca.txt foi copiado na 0.5: a Spiked Club da 1.0 tem 15-25 e 1,4 ataques/s (era 24 de máximo e 1,45).
      // O app tem de apontar essa diferença jogo x PoB, não escondê-la.
      expect(crossCheck(p.shown, r.item.props)).toEqual(diferencas05[f] ?? [])
      // qualidade só a do texto (o frasco de mana não tem qualidade no jogo)
      expect(r.item.props?.quality ?? 0).toBe(p.quality ?? 0)
    })
  }

  it('linhas que o PoB não entende aparecem (frasco), não somem', async () => {
    const p = parseCtrlC(readFileSync(resolve(dir, '11-magico-frasco.txt'), 'utf8'), dict, bases)
    const r = await engine.request('compare', { raw: toPobRaw(p).raw })
    expect(r.item.unsupportedLines).toContain('Removes 15% of Life Recovered from Mana when used')
  })

  it('nada do item some: mod que não mexe em número mostrado vai para "outros efeitos" (cetro com Malícia e mods de aliados)', async () => {
    const { ItemEvaluator } = await import('../src/main/item/ItemEvaluator')
    const ev = new ItemEvaluator(engine, resolve(__dirname, '../data/trade2'))
    const out = await ev.evaluateText(readFileSync(resolve(dir, '03-raro-cetro.txt'), 'utf8'))
    expect(out.ok).toBe(true)
    const others = out.evaluation!.slots[0]!.others!
    expect(others).toContain('Concede Habilidade: Nível 8 Malícia · skill do item: DPS dela ainda sem dado')
    expect(others.some((o) => o.startsWith('Aliados em sua presença') && o.endsWith('não muda nenhum número mostrado'))).toBe(true)
    // mana máxima muda número mostrado: não vai para outros efeitos
    expect(others.some((o) => o.includes('de mana máximo'))).toBe(false)
  })
})
