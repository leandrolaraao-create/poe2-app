// Fase 13: filtro de loot. 1) os dados batem com o jogo; 2) o texto: ordem, condições e avisos; 3) no motor, com uma build real.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { FiltroLoot } from '../src/main/build/FiltroLoot'
import dadosJson from '@shared/data/filtro-loot.json'
import { CLASSES_ARMA, gerarFiltro, nomeDeFiltro, pecasDoFiltro, type FiltroDados } from '@shared/filtroLoot'
import type { EquippedSlot } from '@shared/engine'
import type { ModRankSlot, ModRow } from '@shared/modRank'
import type { AppSettings } from '@shared/ipc'

const d = dadosJson as unknown as FiltroDados
const eq = (slot: string, baseName: string, rarity = 'RARE'): EquippedSlot => ({ slot, item: { baseName, rarity, requirements: {}, unsupportedLines: [] } })
const linha = (slot: string, id: string, type: 'Prefix' | 'Suffix', valor: number): ModRow => {
  const m = d.mods.find((x) => x[0] === id)!
  return { slot, id, group: m[2], type, level: m[3], lines: [id], test: [id], nota: { valor } as ModRow['nota'], extras: [], unsupported: [] }
}
const blocos = (t: string): string[] => t.split('\n\n').filter((b) => /^(Show|Hide|# o resto)/.test(b))

describe('fase 13: dados e texto', () => {
  it('classes vêm do código da base no jogo: escudo da 1.0 separado em quatro', () => {
    const c = (n: string) => d.bases.find((b) => b.n === n)?.c
    expect([c('Splintered Tower Shield'), c('Hardwood Targe'), c('Blazon Crest Shield')]).toEqual(['Tower Shields', 'Targes', 'Crest Shields'])
    for (const x of CLASSES_ARMA) expect(d.bases.some((b) => b.c === x), x).toBe(true)
  })
  it('único só pela base; base desconhecida vira aviso; Runeforged acende também a base comum', () => {
    const r = pecasDoFiltro([eq('Ring 1', 'Gold Ring', 'UNIQUE'), eq('Boots', 'Bota Inventada'), eq('Body Armour', 'Runeforged Corsair Coat')], undefined, d)
    expect(r.pecas.map((p) => [p.slot, p.unico])).toEqual([['Ring 1', true], ['Body Armour', false]])
    expect(r.pecas[1]!.bases).toEqual(['Runeforged Corsair Coat', 'Corsair Coat'])
    expect(r.avisos[0]).toContain('sem dado')
  })
  it('mods: tier do nível, o de baixo e os de cima; mod que piora não entra; nível do item = o do maior mod', () => {
    const rank = [{ slot: 'Ring 1', rows: [linha('Ring 1', 'Strength4', 'Suffix', 3), linha('Ring 1', 'Dexterity3', 'Suffix', -1)] }] as ModRankSlot[]
    const p = pecasDoFiltro([eq('Ring 1', 'Gold Ring')], rank, d).pecas[0]!
    expect(p.ilvl).toBe(33)
    expect(p.mods).toHaveLength(1)
    expect(p.mods[0]!.nomes).toEqual(['of the Bear', 'of the Lion', 'of the Gorilla', 'of the Goliath', 'of the Leviathan', 'of the Titan'])
  })
  it('nome que também está em outro mod da classe fica de fora', () => {
    const di: FiltroDados = { fonte: '', jogo: 'x', tags: ['default', 'ring'], bases: [{ n: 'Anel', c: 'Rings', q: 1, d: '', t: [0, 1] }], mods: [['A1', 'Forte', 'A', 1, [1]], ['B1', 'Muito Forte', 'B', 1, [1]]] }
    const row = { slot: 'Ring 1', id: 'A1', group: 'A', type: 'Prefix', level: 1, lines: [], test: ['a'], nota: { valor: 1 }, extras: [], unsupported: [] } as unknown as ModRow
    const p = pecasDoFiltro([eq('Ring 1', 'Anel')], [{ slot: 'Ring 1', rows: [row] }], di).pecas[0]!
    expect(p.mods[0]!.nomes).toEqual([])
    expect(p.ambiguos).toEqual(['Forte'])
  })
  it('ordem dos blocos, defesa da base, esconder e Import no fim', () => {
    const rank = [{ slot: 'Body Armour', rows: [linha('Body Armour', 'IncreasedLife5', 'Prefix', 5), linha('Body Armour', 'FireResist3', 'Suffix', 4)] }] as ModRankSlot[]
    const { pecas } = pecasDoFiltro([eq('Weapon 1', 'Greatbow'), eq('Body Armour', 'Corsair Coat'), eq('Ring 1', 'Gold Ring', 'UNIQUE')], rank, d)
    const r = gerarFiltro({ nome: 'x\nShow' }, pecas, { minMods: 2, esconder: 'normais', importar: 'NeverSink' }, d)
    const b = blocos(r.texto)
    expect(b[0]).toContain('HasExplicitMod >=2 "')
    expect(b[1]).toMatch(/ItemLevel >= \d+\n\tBaseType == "Corsair Coat"/)
    const corpo = b.find((x) => x.includes('Class == "Body Armours"') && x.includes('DropLevel'))!
    expect(corpo).toContain('BaseArmour = 0\n\tBaseEvasion > 0\n\tBaseEnergyShield = 0')
    const hide = b.filter((x) => x.startsWith('Hide'))
    expect(hide).toHaveLength(1)
    expect(hide[0]).toContain('Rarity Normal Magic\n')
    expect(hide[0]).not.toMatch(/"Bows"|"Body Armours"|"Rings"/)
    expect(b.at(-1)).toContain('Import "NeverSink.filter" Optional')
    expect(r.texto.split('\n')[0]).toContain('x Show')
  })
  it('sem arma na build não esconde nada; nome de filtro com pasta é recusado', () => {
    const { pecas } = pecasDoFiltro([eq('Ring 1', 'Gold Ring')], undefined, d)
    const r = gerarFiltro({ nome: 'x' }, pecas, { minMods: 2, esconder: 'raros', importar: '..\\a' }, d)
    expect(r.texto).not.toMatch(/^Hide|^Import/m)
    expect(r.avisos.join(' ')).toContain('nada foi escondido')
    expect(nomeDeFiltro('a"b')).toBeUndefined()
    expect(nomeDeFiltro('meu.filter')).toBe('meu.filter')
  })
})

describe.skipIf(!hasTestEngine())('fase 13: no motor', () => {
  it('gera da build e da referência; toda base, classe e nome de mod do texto existe nos dados do jogo', async () => {
    const ler = (f: string) => readFileSync(resolve(__dirname, 'fixtures', f), 'utf8')
    const motor = async (xml: string, nome: string) => {
      const w = new EngineProcess(testEnginePaths(), 600000)
      await w.start()
      await w.request('load_xml', { xml, name: nome })
      return w
    }
    const f = new FiltroLoot({
      motor, principal: () => undefined, referencia: () => ({ xml: ler('build-a.xml'), nome: 'guia' }), dados: () => d,
      settings: () => ({ notaObjetivo: 'equilibrio', notaPesoDano: 50 }) as AppSettings, progresso: () => {}, log: () => {}
    })
    await expect(f.gerar({ de: 'minha', mods: false, minMods: 2, esconder: 'nada' })).rejects.toThrow('importe a sua build')
    const r = await f.gerar({ de: 'referencia', mods: true, minMods: 2, esconder: 'raros' })
    if (process.env.FILTRO_SAIDA) (await import('node:fs')).writeFileSync(process.env.FILTRO_SAIDA, JSON.stringify(r, null, 1))
    expect(r.pecas.length).toBeGreaterThan(5)
    expect(r.texto).toContain('HasExplicitMod')
    const aspas = (chave: string) => [...r.texto.matchAll(new RegExp(`^\\t${chave} .*$`, 'gm'))].flatMap((m) => [...m[0].matchAll(/"([^"]+)"/g)].map((x) => x[1]!))
    const bases = new Set(d.bases.map((b) => b.n)), classes = new Set(d.bases.map((b) => b.c)), nomes = new Set(d.mods.map((m) => m[1]))
    expect(aspas('BaseType').filter((x) => !bases.has(x))).toEqual([])
    expect(aspas('Class').filter((x) => !classes.has(x))).toEqual([])
    expect(aspas('HasExplicitMod').filter((x) => !nomes.has(x))).toEqual([])
  }, 300000)
})
