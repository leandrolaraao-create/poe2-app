// Roteiro rumo ao alvo: avisos honestos do que a referência não diz.
import { describe, expect, it } from 'vitest'
import { avisosRoteiro, type RoteiroRef } from '../src/shared/roteiro'

const base = (o: Partial<RoteiroRef>): RoteiroRef => ({ etapas: [], gemas: [], itens: [], calculos: 0, conjuntos: { itens: 2, gemas: 2 }, ...o })
const etapa = (id: number, asc: number, notas: number[]) => ({ id, title: `P${id}`, points: 10 * id, ascPoints: asc, add: notas.map((n, i) => ({ id: id * 100 + i, name: 'x', asc: false, nota: n })), remove: [], stats: {} })

describe('roteiro', () => {
  it('um conjunto só de itens e de gemas, ascensão igual em todas e nós sem nota viram aviso', () => {
    const a = avisosRoteiro(base({ conjuntos: { itens: 1, gemas: 1 }, etapas: [etapa(1, 8, [0, 0, 1]), etapa(2, 8, [0, 2])] }))
    expect(a.length).toBe(4)
  })
  it('etapas com conjuntos próprios e ascensão crescendo: sem aviso', () => {
    expect(avisosRoteiro(base({ etapas: [etapa(1, 2, [1, 2]), etapa(2, 4, [1])] }))).toEqual([])
  })
})
