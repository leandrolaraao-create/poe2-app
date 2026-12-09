import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ModDictionary, type TradeStatsFile } from '../src/main/item/modDictionary'

const load = (f: string): TradeStatsFile => JSON.parse(readFileSync(resolve(__dirname, '../data/trade2', f), 'utf8'))
const pt = load('stats-ptbr.json')
const en = load('stats-en.json')
const dict = new ModDictionary(pt, en)

describe('dicionário de mods pt-BR -> inglês (dados do trade oficial)', () => {
  it('traduz linhas comuns com o valor do item', () => {
    expect(dict.translateLine('+25 à Força')).toMatchObject({ status: 'traduzida', en: '+25 to Strength' })
    expect(dict.translateLine('+38% à resistência a dano de fogo')).toMatchObject({ status: 'traduzida', en: '+38% to Fire Resistance' })
    expect(dict.translateLine('Dano mágico aumentado em 45%')).toMatchObject({ status: 'traduzida', en: '45% increased Spell Damage' })
    expect(dict.translateLine('+80 de vida máxima')).toMatchObject({ status: 'traduzida', en: '+80 to maximum Life' })
  })

  it('linha com dois valores é marcada (ordem conferida só com exemplos reais)', () => {
    const r = dict.translateLine('Adiciona de 5 a 9 de dano físico aos ataques')
    expect(r).toMatchObject({ status: 'traduzida', en: 'Adds 5 to 9 Physical Damage to Attacks', multiValue: true })
  })

  it('número fixo do texto não é confundido com valor', () => {
    const r = dict.translateLine(ptOf('#% increased Attack Speed per 10 Dexterity').replace('#', '8'))
    expect(r).toMatchObject({ status: 'traduzida', en: '8% increased Attack Speed per 10 Dexterity' })
  })

  it('texto desconhecido fica sem tradução (nunca chuta)', () => {
    expect(dict.translateLine('Isto não é um mod do jogo')).toEqual({ status: 'sem-traducao' })
  })

  it('tradução ambígua devolve as opções, não escolhe sozinha', () => {
    const r = dict.translateLine('Atribui Incendiário')
    expect(r.status).toBe('ambigua')
    expect(r.candidates?.sort()).toEqual(['Allocates Arsonist', 'Allocates Incendiary'])
  })

  it('cobertura: quase todo modelo pt volta para o seu inglês', () => {
    let total = 0, ok = 0, amb = 0
    const ptIdx = new Map<string, string>()
    const dup = new Set<string>()
    for (const g of pt.result) for (const e of g.entries) {
      const k = `${g.id}|${e.id}`
      if (ptIdx.has(k)) dup.add(k)
      ptIdx.set(k, e.text)
    }
    for (const g of en.result) {
      if (g.id === 'pseudo') continue
      for (const e of g.entries) {
        const p = ptIdx.get(`${g.id}|${e.id}`)
        // ids repetidos (variantes de waystone "Area"/"Map") ficam fora desta conta simples
        if (!p || p.includes('\n') || dup.has(`${g.id}|${e.id}`)) continue
        // Quantidade de valores diferente entre os idiomas: o dicionário recusa de propósito (não dá para saber qual valor é qual).
        if (p.split('#').length !== e.text.split('#').length) continue
        total++
        const line = p.replace(/\s*\(Local\)$/i, '').replace(/#/g, '7')
        const want = e.text.replace(/\s*\(Local\)$/i, '').replace(/#/g, '7')
        const r = dict.translateLine(line)
        if (r.status === 'traduzida' && r.en === want) ok++
        else if (r.status === 'ambigua' && r.candidates?.includes(want)) amb++
      }
    }
    // Valores medidos em 08/12/2026; se cair, um patch mudou os textos.
    expect(ok / total).toBeGreaterThan(0.97)
    expect((ok + amb) / total).toBeGreaterThan(0.99)
  })

  function ptOf(enText: string): string {
    for (const g of en.result) {
      const e = g.entries.find((x) => x.text === enText)
      if (e) return pt.result.find((x) => x.id === g.id)!.entries.find((x) => x.id === e.id)!.text
    }
    throw new Error('não achado: ' + enText)
  }
})

describe('forma negativa (reduzido/menos) que o trade não lista', () => {
  it('traduz pela forma positiva e troca só a palavra', () => {
    expect(dict.translateLine('Requisitos de atributo reduzidos em 15%')).toMatchObject({ status: 'traduzida', en: '15% reduced Attribute Requirements' })
    expect(dict.translateLine('Requisitos de atributo aumentados em 15%')).toMatchObject({ status: 'traduzida', en: '15% increased Attribute Requirements' })
  })
})
