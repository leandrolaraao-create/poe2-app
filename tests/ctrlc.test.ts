import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ModDictionary } from '../src/main/item/modDictionary'
import { CtrlCError, parseCtrlC, stripRanges } from '../src/main/item/ctrlc'

const d = (f: string) => JSON.parse(readFileSync(resolve(__dirname, '../data/trade2', f), 'utf8'))
const dict = new ModDictionary(d('stats-ptbr.json'), d('stats-en.json'))
const dir = resolve(__dirname, 'fixtures/ctrlc-ptbr')
const sample = (f: string) => readFileSync(resolve(dir, f), 'utf8')

describe('Ctrl+C em português (amostras reais, modo avançado)', () => {
  it('tira as faixas do modo avançado', () => {
    expect(stripRanges('+18(16-20)% à resistência a dano de frio')).toBe('+18% à resistência a dano de frio')
    expect(stripRanges('Qualidade máxima é de 50(40)%')).toBe('Qualidade máxima é de 50%')
    expect(stripRanges('20.9(18.1-23) de regeneração')).toBe('20.9 de regeneração')
  })

  it('elmo raro: cabeçalho, nomes depois do aviso, exigências, runa e mods', () => {
    const it = parseCtrlC(sample('02-raro-elmo.txt'), dict)
    expect(it).toMatchObject({
      itemClass: 'Elmos', rarity: 'RARE', name: 'GuaridaEmpyreana', basePt: 'Coroa do Deserto',
      itemLevel: 80, quality: 20, sockets: 1, levelReq: 51, attrReq: { int: 73 }, corrupted: true, cannotUseNotice: true, advanced: true
    })
    expect(it.lines.find((l) => l.kind === 'rune')).toMatchObject({ en: '16% increased Armour, Evasion and Energy Shield' })
    expect(it.lines.filter((l) => l.kind === 'explicit').map((l) => l.en)).toEqual([
      '21% increased Rarity of Items found', '+30 to maximum Energy Shield', '22% increased Energy Shield', '+21 to maximum Life',
      '+18% to Cold Resistance', '+2 to Level of all Minion Skills', '1.4 Life Regeneration per second'
    ])
  })

  it('único: corrupção vira linha à parte e a frase do lore não entra como mod', () => {
    const it = parseCtrlC(sample('01-unico-maca.txt'), dict)
    expect(it).toMatchObject({ rarity: 'UNIQUE', name: 'Abissotimbral', basePt: 'Clava Cravada', levelReq: 16, attrReq: { str: 31 }, corrupted: true })
    expect(it.lines.filter((l) => l.kind === 'corruption').map((l) => l.en)).toEqual(['Adds 2 to 37 Lightning Damage'])
    expect(it.lines.some((l) => l.pt.includes('lealdade'))).toBe(false)
    expect(it.lines.find((l) => l.pt.startsWith('Aumentos e reduções'))?.en).toBe('Increases and Reductions to Minion Attack Speed also affect you')
  })

  it('cinto: implícito do modo avançado', () => {
    const it = parseCtrlC(sample('07-raro-cinto.txt'), dict)
    expect(it.lines.filter((l) => l.kind === 'implicit').map((l) => l.en)).toEqual(['+138 to Armour'])
  })

  it('sem a lista de bases, não inventa a base em inglês', () => {
    const it = parseCtrlC(sample('05-raro-luvas.txt'), dict)
    expect(it.basePt).toBe('Luvas Intrincadas')
    expect(it.baseEn).toBeUndefined()
  })

  it('todas as linhas de mod das 13 amostras: traduzidas ou marcadas, nunca inventadas', () => {
    const report: string[] = []
    for (const f of readdirSync(dir)) {
      const it = parseCtrlC(sample(f), dict)
      for (const l of it.lines) if (l.status !== 'traduzida') report.push(`${f}: [${l.status}] ${l.pt}`)
    }
    // Registro do que ainda não traduz (deve ser revisto a cada amostra nova).
    expect(report).toMatchSnapshot()
  })

  it('texto que não é item', () => {
    expect(() => parseCtrlC('qualquer coisa', dict)).toThrow(CtrlCError)
  })

  it('item Normal (branco): só a base, sem nome', () => {
    // montado no formato das amostras (raridade "Normal" vista no print do Leandro de 08/12; falta amostra real)
    const t = 'Classe do Item: Peitorais\nRaridade: Normal\nCouraça Enferrujada\n--------\nArmadura: 35\n--------\nRequer: Nível 5\n--------\nNível do Item: 10\n'
    expect(parseCtrlC(t, dict)).toMatchObject({ rarity: 'NORMAL', name: undefined, basePt: 'Couraça Enferrujada', itemLevel: 10 })
  })

  it('skill concedida pelo item vira "Grants Skill" para o PoB', () => {
    const it = parseCtrlC(sample('03-raro-cetro.txt'), dict)
    expect(it.lines.find((l) => l.pt.startsWith('Concede'))).toMatchObject({ en: 'Grants Skill: Level 8 Malice', status: 'traduzida', kind: 'implicit' })
    const t = 'Classe do Item: Cajados\nRaridade: Mágico\nCajado Cinzento Selante da Absorção\n--------\nConcede Habilidade: Disparo Flamejante nível 2\n--------\nNível do Item: 10\n'
    expect(parseCtrlC(t, dict).lines[0]).toMatchObject({ en: 'Grants Skill: Level 2 Firebolt' })
  })
})
