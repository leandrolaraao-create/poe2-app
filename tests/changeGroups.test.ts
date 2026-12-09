import { describe, expect, it } from 'vitest'
import { groupChanges } from '../src/shared/changeGroups'

describe('groupChanges', () => {
  it('faixas na ordem fixa, ganhos à esquerda, perdas à direita, quebra junto da perda que a causa', () => {
    const g = groupChanges(['−12 vida', '+7% raio (0%→7%)', '+3,1% DPS', '+23 ES', '⚠ falta 5 de Força', '−10 Força', '▲ −3 custo de mana', '−40 armadura'])
    expect(g.map((x) => x.group)).toEqual(['ataque', 'defesa', 'resist', 'atributos'])
    expect(g[1]).toMatchObject({ gains: ['+23 ES'], losses: ['−12 vida', '−40 armadura'] })
    expect(g[3]).toMatchObject({ gains: ['▲ −3 custo de mana'], losses: ['⚠ falta 5 de Força', '−10 Força'] })
  })
  it('esconde categorias sem mudança; resist que sai do cap vai para resistências', () => {
    expect(groupChanges(['+14 vida']).map((x) => x.group)).toEqual(['defesa'])
    expect(groupChanges(['⚠ fogo sai do cap: 75%→70%'])[0]).toMatchObject({ group: 'resist', losses: ['⚠ fogo sai do cap: 75%→70%'] })
    expect(groupChanges(['⚠ desliga Contagion'])[0]!.group).toBe('ataque')
  })
})
