import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ModDictionary } from '../src/main/item/modDictionary'
import { crossCheck, parseCtrlC, toPobRaw } from '../src/main/item/ctrlc'
import { buildBaseMap, loadBaseResolver } from '../src/main/item/baseNames'
import { EngineProcess } from '../src/main/engine/EngineProcess'

const root = resolve(__dirname, '..')
const d = (f: string) => JSON.parse(readFileSync(resolve(root, 'data/trade2', f), 'utf8'))
const paths = { luajit: resolve(root, 'vendor/luajit/src/luajit'), pobSrc: resolve(root, 'vendor/pob/src'), bridge: resolve(root, 'engine/bridge.lua'), luaCPath: resolve(root, 'vendor/luamods/?.so') }
const dir = resolve(__dirname, 'fixtures/ctrlc-ptbr')
const dict = new ModDictionary(d('stats-ptbr.json'), d('stats-en.json'))
const bases = loadBaseResolver(d('items-ptbr.json'), d('items-en.json'))

describe('nomes de base pt -> inglês (lista de itens do trade)', () => {
  it('pareia por âncoras dos únicos e deixa sem tradução os trechos que não batem', () => {
    const { stats } = buildBaseMap(d('items-ptbr.json'), d('items-en.json'))
    // medido em 08/12/2026
    expect(stats.anchors).toBe(674)
    expect(stats.pairedBetweenAnchors).toBe(1506)
    expect(stats.unresolved).toBe(937)
  })
  it('acha a base dentro do nome de item mágico', () => {
    expect(bases.findIn('Frasco de Vida Gigantesco Vertiginoso do Médico')).toEqual({ pt: 'Frasco de Vida Gigantesco', en: 'Gargantuan Life Flask' })
  })
})

describe.skipIf(!existsSync(paths.luajit))('13 itens reais no motor do PoB', () => {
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

  for (const f of readdirSync(dir)) {
    it(`${f}: base certa e armadura/ES/dano/espírito do PoB = o que o jogo mostra`, async () => {
      const p = parseCtrlC(readFileSync(resolve(dir, f), 'utf8'), dict, bases)
      expect(p.baseEn).toBe(expected[f]!.base)
      const r = await engine.request('compare', { raw: toPobRaw(p).raw })
      expect(r.slots.map((s) => s.slot)).toEqual(expected[f]!.slots)
      expect(crossCheck(p.shown, r.item.props)).toEqual([])
      // qualidade só a do texto (o frasco de mana não tem qualidade no jogo)
      expect(r.item.props?.quality ?? 0).toBe(p.quality ?? 0)
    })
  }

  it('linhas que o PoB não entende aparecem (frasco), não somem', async () => {
    const p = parseCtrlC(readFileSync(resolve(dir, '11-magico-frasco.txt'), 'utf8'), dict, bases)
    const r = await engine.request('compare', { raw: toPobRaw(p).raw })
    expect(r.item.unsupportedLines).toContain('Removes 15% of Life Recovered from Mana when used')
  })
})
