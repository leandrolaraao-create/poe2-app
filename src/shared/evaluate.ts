// Avaliação de um item (Fase 1): transforma os números do PoB em variações, alertas e o selo.
// Nada aqui calcula build: só compara o "antes" e o "depois" que o motor devolveu.
// Escolhas do app (não são dados do jogo) estão marcadas com "ESCOLHA DO APP".

import type { CompareResult, ItemInfo, ReqSources, SlotComparison, StatKey, Stats } from './engine'

export type Attr = 'Str' | 'Dex' | 'Int'
export type Element = 'Fire' | 'Cold' | 'Lightning' | 'Chaos'

export const ELEMENT_PT: Record<Element, string> = { Fire: 'fogo', Cold: 'frio', Lightning: 'raio', Chaos: 'caos' }
export const ATTR_PT: Record<Attr, string> = { Str: 'Força', Dex: 'Destreza', Int: 'Inteligência' }

export interface Delta {
  key: StatKey
  before?: number
  after?: number
  /** after - before; ausente se faltar um dos dois (sem dado) */
  diff?: number
  /** variação relativa em %; ausente se before for 0 ou sem dado */
  pct?: number
}

export interface ResistDelta extends Delta {
  element: Element
  /** quanto falta para o cap antes/depois (Missing<Elem>Resist do PoB) */
  missingBefore?: number
  missingAfter?: number
}

export type Breakage =
  | { kind: 'skill-desligada'; skill?: string; reason?: string }
  | { kind: 'requisito'; attr: Attr; need: number; have: number; source?: string }
  | { kind: 'custo-mana'; cost: number; available: number }
  | { kind: 'custo-vida'; cost: number; available: number }
  | { kind: 'resist-saiu-do-cap'; element: Element; before: number; after: number; missing: number }

export interface Usability {
  /** true = pode usar agora; false = falta algo; undefined = sem dado */
  canUse?: boolean
  levelReq?: number
  charLevel?: number
  /** quantos níveis faltam (0 se já pode) */
  levelsToGo?: number
  /** atributos que faltam com o item equipado neste slot */
  missingAttrs: { attr: Attr; need: number; have: number }[]
}

export type Verdict = 'melhor' | 'pior' | 'misto' | 'igual' | 'sem-dado'

export interface SlotEvaluation {
  slot: string
  current?: ItemInfo
  dps: Delta
  life: Delta
  es: Delta
  resists: ResistDelta[]
  breaks: Breakage[]
  usability: Usability
  verdict: Verdict
  /** as duas linhas principais do selo, em português */
  seal: string[]
}

export interface ItemEvaluation {
  item: ItemInfo
  mainSkill?: string
  slots: SlotEvaluation[]
}

function delta(key: StatKey, before: Stats, after: Stats): Delta {
  const b = before[key]
  const a = after[key]
  const d: Delta = { key, before: b, after: a }
  if (typeof a === 'number' && typeof b === 'number') {
    d.diff = a - b
    if (b !== 0) d.pct = ((a - b) / Math.abs(b)) * 100
  }
  return d
}

const ELEMENTS: Element[] = ['Fire', 'Cold', 'Lightning', 'Chaos']

function resistDelta(el: Element, before: Stats, after: Stats): ResistDelta {
  const d = delta(`${el}Resist` as StatKey, before, after) as ResistDelta
  d.element = el
  d.missingBefore = before[`Missing${el}Resist` as StatKey]
  d.missingAfter = after[`Missing${el}Resist` as StatKey]
  return d
}

/** ESCOLHA DO APP: diferenças menores que isso contam como "igual" (ruído de arredondamento). */
const EPS = 1e-6

function findBreaks(r: CompareResult, s: SlotComparison): Breakage[] {
  const out: Breakage[] = []
  const before = r.before
  const after = s.after

  // 1) skill principal desligada pela troca
  const msA = s.mainSkillAfter
  if (msA?.disableReason && !r.mainSkillBefore?.disableReason) {
    out.push({ kind: 'skill-desligada', skill: msA.name ?? r.mainSkillBefore?.name, reason: msA.disableReason })
  }

  // 2) requisito de atributo que passa a faltar (antes estava atendido)
  for (const attr of ['Str', 'Dex', 'Int'] as Attr[]) {
    const needA = after[`Req${attr}` as StatKey]
    const haveA = after[attr as StatKey]
    const needB = before[`Req${attr}` as StatKey]
    const haveB = before[attr as StatKey]
    if (typeof needA !== 'number' || typeof haveA !== 'number') continue
    const okBefore = typeof needB === 'number' && typeof haveB === 'number' ? needB <= haveB : true
    if (needA > haveA && okBefore) {
      const src: ReqSources[Attr] = s.reqSourcesAfter?.[attr]
      // Quem pede é o próprio item novo: isso não quebra nada, é "ainda não pode usar" (usabilidade).
      // "Quebra" é quando o item novo tira atributo que outra gema/item já equipado precisa.
      if (src?.slot === s.slot) continue
      out.push({ kind: 'requisito', attr, need: needA, have: haveA, source: src?.name })
    }
  }

  // 3) custo da skill que deixa de caber na mana/vida livre
  const pairs: ['ManaCost' | 'LifeCost', 'ManaUnreserved' | 'LifeUnreserved', 'custo-mana' | 'custo-vida'][] = [
    ['ManaCost', 'ManaUnreserved', 'custo-mana'],
    ['LifeCost', 'LifeUnreserved', 'custo-vida']
  ]
  for (const [costK, poolK, kind] of pairs) {
    const cA = after[costK], pA = after[poolK], cB = before[costK], pB = before[poolK]
    if (typeof cA !== 'number' || typeof pA !== 'number' || cA <= 0) continue
    const okBefore = typeof cB === 'number' && typeof pB === 'number' ? cB <= pB : true
    if (cA > pA && okBefore) out.push({ kind, cost: cA, available: pA })
  }

  // 4) resistência que estava no cap e sai dele
  for (const el of ELEMENTS) {
    const mB = before[`Missing${el}Resist` as StatKey]
    const mA = after[`Missing${el}Resist` as StatKey]
    const rB = before[`${el}Resist` as StatKey]
    const rA = after[`${el}Resist` as StatKey]
    if (mB === 0 && typeof mA === 'number' && mA > 0 && typeof rB === 'number' && typeof rA === 'number') {
      out.push({ kind: 'resist-saiu-do-cap', element: el, before: rB, after: rA, missing: mA })
    }
  }
  return out
}

function usability(r: CompareResult, s: SlotComparison): Usability {
  const req = r.item.requirements
  const u: Usability = { levelReq: req.level, charLevel: r.level, missingAttrs: [] }
  let unknown = false
  if (typeof req.level === 'number' && req.level > 0) {
    if (typeof r.level === 'number') u.levelsToGo = Math.max(0, req.level - r.level)
    else unknown = true
  } else {
    u.levelsToGo = 0
  }
  // Atributos com o item já no lugar (o próprio item pode dar o atributo que ele pede, ou tirar o do item antigo).
  for (const attr of ['Str', 'Dex', 'Int'] as Attr[]) {
    const need = req[attr.toLowerCase() as 'str' | 'dex' | 'int']
    if (typeof need !== 'number' || need <= 0) continue
    const have = s.after[attr as StatKey]
    if (typeof have !== 'number') { unknown = true; continue }
    if (have < need) u.missingAttrs.push({ attr, need, have })
  }
  if (u.missingAttrs.length > 0 || (u.levelsToGo ?? 0) > 0) u.canUse = false
  else if (!unknown) u.canUse = true
  return u
}

const ATTR_SHORT: Record<Attr, string> = { Str: 'For', Dex: 'Des', Int: 'Int' }

/** Resumo curto do que falta para usar: "Nv 34 (faltam 3) · +31 Int". Vazio se pode usar ou sem dado. */
export function useNote(u: Usability | undefined): string {
  if (!u || u.canUse !== false) return ''
  const parts: string[] = []
  if (u.levelsToGo) parts.push(`Nv ${u.levelReq} (faltam ${u.levelsToGo})`)
  for (const m of u.missingAttrs) parts.push(`+${nf0.format(m.need - m.have)} ${ATTR_SHORT[m.attr]}`)
  return parts.join(' · ')
}

function verdictOf(deltas: Delta[], breaks: Breakage[]): Verdict {
  let up = 0, down = 0, known = 0
  for (const d of deltas) {
    if (typeof d.diff !== 'number') continue
    known++
    if (d.diff > EPS) up++
    else if (d.diff < -EPS) down++
  }
  if (breaks.length > 0) down++
  if (known === 0 && breaks.length === 0) return 'sem-dado'
  if (up > 0 && down === 0) return 'melhor'
  if (down > 0 && up === 0) return 'pior'
  if (up > 0 && down > 0) return 'misto'
  return 'igual'
}

const nf0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const nf1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
const signed = (n: number, f = nf0): string => (n > 0 ? '+' : n < 0 ? '−' : '±') + f.format(Math.abs(n))

export function describeBreak(b: Breakage): string {
  switch (b.kind) {
    case 'skill-desligada':
      return `⚠ desliga ${b.skill ?? 'a skill principal'}${b.reason ? ` (${b.reason})` : ''}`
    case 'requisito':
      return `⚠ falta ${nf0.format(b.need - b.have)} de ${ATTR_PT[b.attr]}${b.source ? ` para ${b.source}` : ''}`
    case 'custo-mana':
      return `⚠ mana livre (${nf0.format(b.available)}) não cobre o custo (${nf0.format(b.cost)})`
    case 'custo-vida':
      return `⚠ vida livre (${nf0.format(b.available)}) não cobre o custo (${nf0.format(b.cost)})`
    case 'resist-saiu-do-cap':
      return `⚠ ${ELEMENT_PT[b.element]} sai do cap: ${nf0.format(b.before)}%→${nf0.format(b.after)}%`
  }
}

/**
 * ESCOLHA DO APP: as duas linhas do selo.
 * 1º o que a troca quebra (é o que torna um "+DPS" falso), 2º o DPS, 3º resistência que cruza o cap,
 * 4º vida, 5º ES, 6º a maior variação de resistência restante.
 */
function sealLines(dps: Delta, life: Delta, es: Delta, resists: ResistDelta[], breaks: Breakage[]): string[] {
  const lines: string[] = breaks.map(describeBreak)
  if (typeof dps.diff === 'number' && Math.abs(dps.diff) > EPS) {
    lines.push(typeof dps.pct === 'number' ? `${signed(dps.pct, nf1)}% DPS` : `${signed(dps.diff)} DPS`)
  } else if (dps.after === undefined) {
    lines.push('DPS: sem dado')
  }
  const crossing = resists.filter((r) => typeof r.diff === 'number' && Math.abs(r.diff) > EPS &&
    (r.missingBefore === 0) !== (r.missingAfter === 0) && !breaks.some((b) => b.kind === 'resist-saiu-do-cap' && b.element === r.element))
  for (const r of crossing) lines.push(`${ELEMENT_PT[r.element]} ${nf0.format(r.before!)}%→${nf0.format(r.after!)}%${r.missingAfter === 0 ? ' (cap)' : ''}`)
  if (typeof life.diff === 'number' && Math.abs(life.diff) > EPS) lines.push(`${signed(life.diff)} vida`)
  if (typeof es.diff === 'number' && Math.abs(es.diff) > EPS) lines.push(`${signed(es.diff)} ES`)
  const rest = resists
    .filter((r) => typeof r.diff === 'number' && Math.abs(r.diff) > EPS && !crossing.includes(r))
    .sort((a, b) => Math.abs(b.diff!) - Math.abs(a.diff!))
  for (const r of rest) lines.push(`${ELEMENT_PT[r.element]} ${nf0.format(r.before!)}%→${nf0.format(r.after!)}%`)
  if (lines.length === 0) lines.push('sem mudança')
  return lines.slice(0, 2)
}

export function evaluate(r: CompareResult): ItemEvaluation {
  const slots = r.slots.map((s): SlotEvaluation => {
    const dps = delta('CombinedDPS', r.before, s.after)
    const life = delta('Life', r.before, s.after)
    const es = delta('EnergyShield', r.before, s.after)
    const resists = ELEMENTS.map((el) => resistDelta(el, r.before, s.after))
    const breaks = findBreaks(r, s)
    return {
      slot: s.slot,
      current: s.current,
      dps, life, es, resists, breaks,
      usability: usability(r, s),
      verdict: verdictOf([dps, life, es, ...resists], breaks),
      seal: sealLines(dps, life, es, resists, breaks)
    }
  })
  return { item: r.item, mainSkill: r.mainSkillBefore?.name, slots }
}
