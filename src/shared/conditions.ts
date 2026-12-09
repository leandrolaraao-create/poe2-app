import type { ConditionApplier, ConditionBoxOn, ConditionsReport, ConditionSource, ConditionStatus } from './engine'
import { gemPt } from './gemNames'
import { nodePt } from './nodeNames'
import { SLOT_PT } from './sealFormat'

/** Linha do grafo de condições pronta para a tela (textos em português quando há fonte oficial, senão "(en)"). */
export interface ConditionRow {
  status: ConditionStatus
  estado: string
  /** nome do estado em português (trade oficial); sem par = nome do PoB "(en)" */
  estadoPt: string
  /** a linha da build, em português quando o trade tem o par */
  texto: string
  /** de onde vem a linha (nó da árvore, item no slot, habilidade) */
  de: string
  /** quem aplica o estado na build */
  por: string[]
  /** caixas da Configuração do PoB (rótulo em inglês, como no PoB) */
  caixas: { var: string; rotulo: string; ligada: boolean }[]
}

export interface ConditionBoxView {
  var: string
  rotulo: string
  estados: string[]
  /** só nas caixas que o app ligou: a linha que pediu e quem aplica */
  linha?: string
  por?: string[]
}

export interface ConditionView {
  rows: ConditionRow[]
  /** caixas ligadas na Configuração do PoB sem nada na build que aplique o estado */
  semFonte: ConditionBoxView[]
  /** caixas que o app ligou (opção "ligar sozinho") */
  ligadas: ConditionBoxView[]
  auto: boolean
  counts: Record<ConditionStatus, number>
}

const arr = <T>(x: T[] | Record<string, never> | undefined): T[] => (Array.isArray(x) ? x : [])

type ToPt = (line: string) => string | undefined

export function sourceLabel(o: ConditionSource): string {
  if (o.tipo === 'arvore') return 'Árvore: ' + (nodePt(o.id ?? '', o.nome) ?? `${o.nome ?? 'nó ' + o.id} (en)`)
  if (o.tipo === 'item') return `Item (${(o.slot && SLOT_PT[o.slot]) ?? o.slot ?? 'joia'}): ${o.nome ?? 'sem nome'}`
  const nome = gemPt(o.nome) ?? `${o.nome ?? 'sem nome'} (en)`
  return (o.tipo === 'suporte' ? 'Suporte: ' : 'Habilidade: ') + nome
}

const dec2 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })

function applierLabel(a: ConditionApplier, toPt: ToPt, estado: string): string {
  const de = sourceLabel(a.origem)
  // prova pelo número do PoB (chance por acerto ou acúmulo médio) ou pela linha do catálogo
  if (a.pob) {
    const v = dec2.format(a.valor ?? 0)
    return /ChanceOnHit$/.test(a.pob) ? `${de}: o PoB calcula ${v}% de chance de ${estado} por acerto` : `${de}: o PoB calcula acúmulo médio de ${estado} ${v} por acerto`
  }
  if (a.origem.tipo === 'arvore' || a.origem.tipo === 'item') return `${de}: ${a.texto ? (toPt(a.texto) ?? a.texto + ' (en)') : ''}`
  return de
}

const uniq = (xs: string[]) => [...new Set(xs)]

export function conditionView(
  report: ConditionsReport,
  ligadas: ConditionBoxOn[],
  auto: boolean,
  toPt: ToPt,
  estadosPt: Record<string, { en: string; pt?: string }>
): ConditionView {
  const estadoPt = (e: string, pt?: string) => pt ?? estadosPt[e]?.pt ?? `${estadosPt[e]?.en ?? e} (en)`
  const counts: Record<ConditionStatus, number> = { ativo: 0, 'pode-ligar': 0, 'fonte-sem-caixa': 0, inativo: 0, 'sem-dado': 0 }
  const rows = arr(report.linhas).map((l): ConditionRow => {
    counts[l.status]++
    const en = l.origem.linha ?? l.texto
    return {
      status: l.status,
      estado: l.estado,
      estadoPt: estadoPt(l.estado, l.estadoPt),
      texto: toPt(en) ?? `${en} (en)`,
      de: sourceLabel(l.origem),
      por: uniq((l.aplicadores ?? []).map((a) => applierLabel(a, toPt, estadoPt(l.estado, l.estadoPt)))),
      caixas: arr(l.caixas)
    }
  })
  return {
    rows,
    semFonte: arr(report.caixasSemFonte).map((c) => ({ var: c.var, rotulo: c.rotulo, estados: c.estados.map((e) => estadoPt(e)) })),
    ligadas: ligadas.map((c) => ({
      var: c.var,
      rotulo: c.rotulo,
      estados: [estadoPt(c.estado)],
      linha: toPt(c.linha) ?? `${c.linha} (en)`,
      por: uniq((c.aplicadores ?? []).map((a) => applierLabel(a, toPt, estadoPt(c.estado))))
    })),
    auto,
    counts
  }
}
