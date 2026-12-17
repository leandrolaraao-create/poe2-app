import { describe, expect, it } from 'vitest'
import { conditionView } from '../src/shared/conditions'
import type { ConditionsReport } from '../src/shared/engine'

const estados = { shock: { en: 'Shock', pt: 'eletrificado' }, ignite: { en: 'Ignite' } }

describe('conditionView', () => {
  const report: ConditionsReport = {
    linhas: [
      { estado: 'shock', texto: 'Gain 8% of Physical Damage as Extra Cold Damage against Shocked Enemies', origem: { tipo: 'arvore', id: 1, nome: 'Some Node' }, status: 'pode-ligar',
        caixas: [{ var: 'conditionEnemyShocked', rotulo: 'Is the enemy Shocked?', ligada: false }],
        aplicadores: [{ pob: 'ShockChanceOnHit', valor: 3.134, origem: { tipo: 'habilidade', nome: 'Orb' } }] },
      { estado: 'ignite', texto: 'x', origem: { tipo: 'item', slot: 'Helmet', nome: 'Elmo X', linha: '30% increased Damage against Ignited Enemies' }, status: 'inativo' }
    ],
    caixasSemFonte: {}
  }
  const v = conditionView(report, [], false, (l) => (l === '30% increased Damage against Ignited Enemies' ? 'trad' : undefined), estados)
  it('conta por status e traduz quando há par', () => {
    expect(v.counts['pode-ligar']).toBe(1)
    expect(v.counts.inativo).toBe(1)
    expect(v.rows[1]!.texto).toBe('trad')
    expect(v.rows[1]!.de).toBe('Item (Elmo): Elmo X')
    expect(v.rows[0]!.texto).toMatch(/\(en\)$/)
  })
  it('estado sem nome pt fica "(en)"; aplicador pelo número do PoB em pt-BR', () => {
    expect(v.rows[1]!.estadoPt).toBe('Ignite (en)')
    expect(v.rows[0]!.por[0]).toBe('Habilidade: Orb (en): o PoB calcula 3,13% de chance de eletrificado por acerto')
    expect(v.semFonte).toEqual([])
  })
})

import { bestUptime, stateUptime } from '../src/shared/conditions'
import { setGameTermsLang } from '@shared/gameTerms'
// estes testes conferem os nomes no modo pt-BR (termos do jogo em português); o padrão do app é inglês
setGameTermsLang('pt')
describe('tempo ativo', () => {
  it('100% de chance: tempo ativo = acertos × duração até o teto', () => {
    expect(stateUptime(1, 0.5, 1)).toBeCloseTo(0.5)
    expect(stateUptime(1, 2, 1)).toBe(1)
  })
  it('chance baixa: 1 − (1 − p)^k · (1 − f·p)', () => {
    expect(stateUptime(0.1, 2.5, 1)).toBeCloseTo(1 - 0.9 ** 2 * (1 - 0.5 * 0.1))
    expect(stateUptime(0.5, 0, 4)).toBe(0)
  })
  it('acúmulo (congelar) fica sem dado; escolhe a habilidade com maior tempo ativo', () => {
    expect(bestUptime([{ pob: 'FreezeBuildupAvg', valor: 0.4, usosPorSeg: 1, origem: { tipo: 'habilidade', nome: 'X' } }], 'congelado').tempoAtivo).toBeUndefined()
    const b = bestUptime([
      { pob: 'ShockChanceOnHit', valor: 2, usosPorSeg: 3, duracao: 4, origem: { tipo: 'habilidade', nome: 'A' } },
      { pob: 'ShockChanceOnHit', valor: 50, usosPorSeg: 1, duracao: 4, origem: { tipo: 'habilidade', nome: 'B' } }
    ], 'eletrificado')
    expect(b.tempoAtivo).toBeCloseTo(1 - 0.5 ** 4)
    expect(b.nota).toMatch(/^B \(en\) sozinha/)
  })
})
