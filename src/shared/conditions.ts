import type { ConditionApplier, ConditionBoxOff, ConditionBoxOn, ConditionSupported, ConditionGain, ConditionsReport, ConditionSource, ConditionStatus } from './engine'
import { gemPt } from './gemNames'
import { nodePt } from './nodeNames'
import { gameTermsEn } from './gameTerms'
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

/** Ganho de uma caixa: o PoB supõe o estado 100% do tempo; ao lado, o ganho com o tempo ativo estimado. */
export interface ConditionGainView {
  var: string
  rotulo: string
  estadoPt: string
  /** dano por segundo a mais com a caixa ligada (PoB, 100% do tempo) */
  ganhoPob?: number
  pctPob?: number
  /** fração do tempo com o estado (0 a 1); ausente = sem dado */
  tempoAtivo?: number
  /** como o tempo ativo foi calculado, ou por que ficou sem dado */
  nota: string
  ganhoAjustado?: number
}

export interface ConditionView {
  rows: ConditionRow[]
  /** caixas ligadas na Configuração do PoB sem nada na build que aplique o estado */
  semFonte: ConditionBoxView[]
  /** caixas que o app ligou (opção "ligar sozinho") */
  ligadas: ConditionBoxView[]
  /** ganho de cada caixa que a build pode ligar, com o tempo ativo */
  ganhos: ConditionGainView[]
  auto: boolean
  /** peça 4: caixas que a Configuração honesta desligou (estavam ligadas na build, sem nada que aplique o estado) */
  desligadas: ConditionBoxView[]
  honesta: boolean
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

/**
 * Fração do tempo em que o alvo tem o estado, com acertos em ritmo fixo: h acertos por segundo, chance p por acerto,
 * duração D. No instante t, valem os acertos dos últimos D segundos: k = ⌊h·D⌋ deles, mais um com probabilidade f = h·D − k.
 * Sem nenhum sucesso: (1 − p)^k · (1 − f·p). Premissas (escolha do app): um alvo, só essa habilidade, todo uso acerta.
 */
export function stateUptime(p: number, hitsPerSec: number, duration: number): number {
  const q = Math.min(1, Math.max(0, p))
  const n = hitsPerSec * duration
  if (!(n > 0)) return 0
  const k = Math.floor(n)
  const f = n - k
  return 1 - Math.pow(1 - q, k) * (1 - f * q)
}

const dec1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })

/** Melhor tempo ativo entre as habilidades que aplicam o estado (cada uma usada sozinha). */
export function bestUptime(aplicadores: ConditionApplier[] | undefined, estadoPt: string): { tempoAtivo?: number; nota: string } {
  let best: { u: number; nota: string } | undefined
  let acumulo = false
  for (const a of aplicadores ?? []) {
    if (!a.pob) continue
    if (!/ChanceOnHit$/.test(a.pob)) { acumulo = true; continue }
    if (!a.duracao || !a.usosPorSeg || a.valor === undefined) continue
    const u = stateUptime(a.valor / 100, a.usosPorSeg, a.duracao)
    if (!best || u > best.u) {
      best = {
        u,
        nota: `${gemPt(a.origem.nome) ?? a.origem.nome ?? '?'} sozinha: ${dec1.format(a.valor)}% de chance por acerto, ` +
          `${dec1.format(a.usosPorSeg)} acertos/s, ${estadoPt} dura ${dec1.format(a.duracao)} s (números do PoB)`
      }
    }
  }
  if (best) return { tempoAtivo: best.u, nota: best.nota }
  if (acumulo) return { nota: `sem dado: ${estadoPt} vem de acúmulo, e o PoB não dá duração por acerto` }
  return { nota: `sem dado: nenhuma habilidade com chance por acerto e duração no PoB (quem aplica vem de um texto do jogo)` }
}

export function conditionView(
  report: ConditionsReport,
  ligadas: ConditionBoxOn[],
  auto: boolean,
  toPt: ToPt,
  estadosPt: Record<string, { en: string; pt?: string }>,
  gains: ConditionGain[] = [],
  desligadas: ConditionBoxOff[] = [],
  honesta = false
): ConditionView {
  const estadoPt = (e: string, pt?: string) => (gameTermsEn() ? estadosPt[e]?.en ?? e : pt ?? estadosPt[e]?.pt ?? `${estadosPt[e]?.en ?? e} (en)`)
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
    ganhos: gains.map((g): ConditionGainView => {
      const ep = estadoPt(g.estado)
      const linha = arr(report.linhas).find((l) => l.estado === g.estado && l.aplicadores?.length)
      const { tempoAtivo, nota } = bestUptime(linha?.aplicadores, ep)
      const ganhoPob = g.after !== undefined && g.before !== undefined ? g.after - g.before : undefined
      return {
        var: g.var, rotulo: g.rotulo, estadoPt: ep, ganhoPob,
        pctPob: ganhoPob !== undefined && g.before ? (ganhoPob / Math.abs(g.before)) * 100 : undefined,
        tempoAtivo, nota,
        ganhoAjustado: ganhoPob !== undefined && tempoAtivo !== undefined ? ganhoPob * tempoAtivo : undefined
      }
    }),
    auto,
    desligadas: desligadas.map((c) => ({ var: c.var, rotulo: c.rotulo, estados: arr(c.estados).map((e) => estadoPt(e)) })),
    honesta,
    counts
  }
}

/** Peça 4: caixa que a referência liga (Configuração do autor) e o que a sua build tem para sustentá-la */
export interface FaltaConfigRow {
  var: string
  rotulo: string
  estados: string[]
  /** falta: a referência aplica e a sua não; tem: as duas aplicam; ref-sem-fonte: nem a referência aplica (o número dela conta a caixa sem nada que aplique) */
  status: 'falta' | 'tem' | 'ref-sem-fonte'
  refPor: string[]
  minhaPor: string[]
}
export function faltaConfig(ref: ConditionSupported[], minha: ConditionSupported[], toPt: ToPt, estadosPt: Record<string, { en: string; pt?: string }>): FaltaConfigRow[] {
  const estadoPt = (e: string) => (gameTermsEn() ? estadosPt[e]?.en ?? e : estadosPt[e]?.pt ?? `${estadosPt[e]?.en ?? e} (en)`)
  const ordem = { falta: 0, 'ref-sem-fonte': 1, tem: 2 } as const
  return ref.filter((c) => c.ligada !== false).map((c): FaltaConfigRow => {
    const m = minha.find((x) => x.var === c.var)
    const estados = arr(c.estados)
    const ep = estados.map(estadoPt).join(', ')
    const refPor = uniq(arr(c.aplicadores).map((a) => applierLabel(a, toPt, ep)))
    const minhaPor = uniq(arr(m?.aplicadores).map((a) => applierLabel(a, toPt, ep)))
    return { var: c.var, rotulo: c.rotulo, estados: estados.map(estadoPt), status: !refPor.length ? 'ref-sem-fonte' : minhaPor.length ? 'tem' : 'falta', refPor, minhaPor }
  }).sort((a, b) => ordem[a.status] - ordem[b.status])
}
