// Fase 4b: nota única do item. Aprovada pelo Leandro em 10/12/2026.
// nota = peso do dano × variação % do dano por segundo + peso da defesa × variação % dos golpes do alvo aguentados.
// Os dois números são do PoB (CombinedDPS e TotalNumberOfHits, contra o alvo escolhido). ESCOLHA DO APP: só a divisão
// entre dano e defesa (objetivo). Resistência abaixo do limite e arma já entram pelos números do PoB, sem peso a mais.

import type { Delta } from './evaluate'

export type Objetivo = 'equilibrio' | 'dano' | 'defesa' | 'personalizado'
export const OBJETIVOS: { id: Objetivo; label: string }[] = [
  { id: 'equilibrio', label: 'Equilíbrio (50% dano, 50% defesa)' },
  { id: 'dano', label: 'Dano (100% dano)' },
  { id: 'defesa', label: 'Defesa (100% defesa)' },
  { id: 'personalizado', label: 'Personalizado (eu escolho o peso)' }
]

/** frações que somam 1 */
export interface Pesos { dano: number; defesa: number }

/** pesoDano em % (0 a 100), só no personalizado */
export function pesosDe(objetivo: Objetivo, pesoDano: number): Pesos {
  if (objetivo === 'dano') return { dano: 1, defesa: 0 }
  if (objetivo === 'defesa') return { dano: 0, defesa: 1 }
  if (objetivo === 'personalizado') {
    const d = Math.min(100, Math.max(0, Math.round(Number.isFinite(pesoDano) ? pesoDano : 50))) / 100
    return { dano: d, defesa: 1 - d }
  }
  return { dano: 0.5, defesa: 0.5 }
}

export interface Nota {
  /** em %; ausente = sem dado */
  valor?: number
  /** variação % do dano por segundo da habilidade principal */
  dano?: number
  /** variação % dos golpes do alvo aguentados */
  defesa?: number
  pesos: Pesos
  /** pesos que entraram de fato (uma parte sem dado passa o peso todo para a outra) */
  usados: Pesos
  aviso?: string
}

export function notaDe(dps: Delta, golpes: Delta, pesos: Pesos): Nota {
  const dano = dps.pct
  const defesa = golpes.pct
  const n: Nota = { dano, defesa, pesos, usados: pesos }
  const temDano = typeof dano === 'number' && pesos.dano > 0
  const temDefesa = typeof defesa === 'number' && pesos.defesa > 0
  if (temDano && temDefesa) n.valor = pesos.dano * dano! + pesos.defesa * defesa!
  else if (temDano) {
    n.valor = dano
    n.usados = { dano: 1, defesa: 0 }
    if (pesos.defesa > 0) n.aviso = 'golpes aguentados sem dado no PoB: nota só com o dano'
  } else if (temDefesa) {
    n.valor = defesa
    n.usados = { dano: 0, defesa: 1 }
    if (pesos.dano > 0) n.aviso = 'dano sem dado no PoB (ex.: dano 0 antes da troca): nota só com a defesa'
  } else n.aviso = 'sem dado: o PoB não deu variação de dano nem de golpes aguentados'
  return n
}

const nf1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
export const pctTxt = (v: number): string => (v > 0 ? '+' : v < 0 ? '−' : '±') + nf1.format(Math.abs(v)) + '%'

/** "nota +12%" ou "nota sem dado" */
export function notaCurta(n: Nota | undefined): string {
  return n && typeof n.valor === 'number' ? `nota ${pctTxt(n.valor)}` : 'nota sem dado'
}

/** a conta, para o "por que esse número?": "+12% = 50% × +20% (dano por segundo) + 50% × +4% (golpes do alvo aguentados)" */
export function notaConta(n: Nota): string {
  if (typeof n.valor !== 'number') return n.aviso ?? 'sem dado'
  const partes: string[] = []
  if (n.usados.dano > 0) partes.push(`${nf1.format(n.usados.dano * 100)}% × ${pctTxt(n.dano!)} (dano por segundo)`)
  if (n.usados.defesa > 0) partes.push(`${nf1.format(n.usados.defesa * 100)}% × ${pctTxt(n.defesa!)} (golpes do alvo aguentados)`)
  return `${pctTxt(n.valor)} = ${partes.join(' + ')}${n.aviso ? ` · ${n.aviso}` : ''}`
}
