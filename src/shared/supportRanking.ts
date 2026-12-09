// Ranking de skills e suportes para a tela do app, a partir do que o PoB calculou (support_ranking).
// Só gemas que já estão na build. Nada é suposto: número que o PoB não deu = "sem dado".
import type { ReqStats, SkillSupports, SupportRanking, SupportSwap } from './engine'

export interface SupportValue {
  name: string
  /** % de DPS que a skill perde sem este suporte (negativo = sem ele a skill dá MAIS dano) */
  pct?: number
}

export interface SwapView {
  out: string
  in: string
  fromSkill?: string
  dpsBefore?: number
  dpsAfter?: number
  pct?: number
  /** a outra skill (que recebe o suporte que saiu): variação de DPS; undefined = ela não tem DPS (efeito não medido) */
  otherPct?: number
  otherHasDps: boolean
  breaks: string[]
}

export interface SkillView {
  group: number
  name: string
  dps?: number
  disableReason?: string
  supports: SupportValue[]
  swaps: SwapView[]
}

export interface SupportView {
  /** skills com dano, do maior DPS para o menor */
  skills: SkillView[]
  /** skills sem DPS no PoB (auras, maldições, gatilhos): não entram no ranking */
  noDps: string[]
  partial: boolean
}

const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])
const pctOf = (a?: number, b?: number) => (typeof a === 'number' && typeof b === 'number' && a !== 0 ? ((b - a) / Math.abs(a)) * 100 : undefined)
const ATTR: [keyof ReqStats, keyof ReqStats, string][] = [['Str', 'ReqStr', 'Força'], ['Dex', 'ReqDex', 'Destreza'], ['Int', 'ReqInt', 'Inteligência']]

/** O que a troca quebra (mesma ideia do "quebra" dos itens): falta atributo, spirit ou mana/vida para o custo, skill desligada. */
export function swapBreaks(w: SupportSwap, before: ReqStats): string[] {
  const out: string[] = []
  const a = w.after
  for (const [have, need, label] of ATTR) {
    const h = a[have], n = a[need]
    const wasOk = (before[have] ?? 0) >= (before[need] ?? 0)
    if (typeof h === 'number' && typeof n === 'number' && n > h && wasOk) out.push(`falta ${Math.round(n - h)} de ${label}`)
  }
  if (typeof a.SpiritUnreserved === 'number' && a.SpiritUnreserved < 0 && (before.SpiritUnreserved ?? 0) >= 0) out.push(`spirit insuficiente (${Math.round(a.SpiritUnreserved)})`)
  if (typeof a.ManaCost === 'number' && typeof a.ManaUnreserved === 'number' && a.ManaCost > a.ManaUnreserved) out.push(`mana livre (${Math.round(a.ManaUnreserved)}) não cobre o custo (${Math.round(a.ManaCost)})`)
  if (w.disableReason) out.push(`desliga a skill (${w.disableReason})`)
  return out
}

export function supportView(r: SupportRanking, maxSwaps = 5): SupportView {
  const skills = arr<SkillSupports>(r.skills)
  const dmg = skills.filter((k) => (k.dps ?? 0) > 0).sort((a, b) => b.dps! - a.dps!)
  const view = dmg.map((k): SkillView => {
    const supports = arr(k.supports)
      .map((s) => ({ name: s.name, pct: typeof s.dpsWithout === 'number' ? pctOf(s.dpsWithout, k.dps) : undefined }))
      .sort((a, b) => (b.pct ?? -Infinity) - (a.pct ?? -Infinity))
    // mesma troca (sai X, entra Y) pode vir de skills diferentes que têm Y: fica a que menos prejudica a outra skill
    const best = new Map<string, SwapView>()
    for (const w of arr<SupportSwap>(k.swaps)) {
      const v: SwapView = {
        out: w.out, in: w.in, fromSkill: w.fromSkill, dpsBefore: k.dps, dpsAfter: w.dps, pct: pctOf(k.dps, w.dps),
        otherHasDps: (w.otherBefore ?? 0) > 0, otherPct: (w.otherBefore ?? 0) > 0 ? pctOf(w.otherBefore, w.otherDps) : undefined,
        breaks: swapBreaks(w, r.before)
      }
      if ((v.pct ?? 0) <= 0.05) continue
      const key = v.out + '\u0000' + v.in
      const cur = best.get(key)
      const harm = (x: SwapView) => (x.breaks.length ? 1000 : 0) + (x.otherHasDps ? -(x.otherPct ?? -100) : 0)
      if (!cur || harm(v) < harm(cur) || (harm(v) === harm(cur) && (v.pct ?? 0) > (cur.pct ?? 0))) best.set(key, v)
    }
    const swaps = [...best.values()].sort((a, b) => (a.breaks.length - b.breaks.length) || (b.pct ?? 0) - (a.pct ?? 0)).slice(0, maxSwaps)
    return { group: k.group, name: k.name ?? '?', dps: k.dps, disableReason: k.disableReason, supports, swaps }
  })
  return { skills: view, noDps: skills.filter((k) => !((k.dps ?? 0) > 0)).map((k) => k.name ?? '?'), partial: r.partial }
}
