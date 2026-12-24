// Avaliação de um item (Fase 1): transforma os números do PoB em variações, alertas e o selo.
// Nada aqui calcula build: só compara o "antes" e o "depois" que o motor devolveu.
// Escolhas do app (não são dados do jogo) estão marcadas com "ESCOLHA DO APP".

import { gemPt, gemPtOrUndefined } from './gemNames'
import type { CompareResult, ItemInfo, ReqSources, SlotComparison, StatKey, Stats } from './engine'
import { notaDe, pesosDe, type Nota, type Pesos } from './nota'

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
  /** fase 4b: golpes do alvo aguentados (TotalNumberOfHits do PoB) e a nota do item */
  golpes?: Delta
  nota?: Nota
  /** números a mais do PoB que mudam com a troca (os que não mudam ficam de fora) */
  extras: ExtraDelta[]
  resists: ResistDelta[]
  breaks: Breakage[]
  usability: Usability
  verdict: Verdict
  /** as duas linhas principais do selo, em português */
  seal: string[]
  /** todas as mudanças contra o equipado, na ordem do selo */
  changes: string[]
  /** DPS da skill principal (primeira) e das skills acompanhadas */
  skills: SkillDps[]
  /** mods do item que não mudam nenhum número mostrado, ou que ficam fora das contas, com o motivo */
  others?: string[]
  /** variação de cada número do PoB (depois − antes), para a ordem de critérios do ranking */
  diffs?: Partial<Record<StatKey, number>>
}

export interface SkillDps extends Delta {
  name?: string
  /** a skill principal da build (o ranking usa esta) */
  main: boolean
}

/** linha de DPS de skill (fica no bloco das skills, fora das faixas ganha/perde) */
export const isDpsLine = (l: string): boolean => /^\S+ dano\/s\b|^dano\/s\b/.test(l)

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

/** números que o app mostra (para saber se um mod do item mexe em algum) */
export const SHOWN_STATS: StatKey[] = ['CombinedDPS', 'Life', 'EnergyShield', 'FireResist', 'ColdResist', 'LightningResist', 'ChaosResist']

/** true se nenhum número mostrado muda entre a e b */
export function sameShown(a: Stats, b: Stats): boolean {
  return [...SHOWN_STATS, ...EXTRA_STATS.map((x) => x.key)].every((k) => (a[k] === undefined && b[k] === undefined) || (typeof a[k] === 'number' && typeof b[k] === 'number' && Math.abs(a[k]! - b[k]!) <= EPS))
}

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
      return `⚠ desliga ${gemPt(b.skill) ?? 'a habilidade principal'}${b.reason ? ` (${b.reason})` : ''}`
    case 'requisito':
      return `⚠ falta ${nf0.format(b.need - b.have)} de ${ATTR_PT[b.attr]}${b.source ? ` para ${gemPtOrUndefined(b.source) ?? b.source}` : ''}`
    case 'custo-mana':
      return `⚠ mana livre (${nf0.format(b.available)}) não cobre o custo (${nf0.format(b.cost)})`
    case 'custo-vida':
      return `⚠ vida livre (${nf0.format(b.available)}) não cobre o custo (${nf0.format(b.cost)})`
    case 'resist-saiu-do-cap':
      return `⚠ ${ELEMENT_PT[b.element]} sai do limite: ${nf0.format(b.before)}%→${nf0.format(b.after)}%`
  }
}

/**
 * ESCOLHA DO APP: a ordem das linhas (o selo mostra as primeiras; o ranking mostra todas).
 * 1º o que a troca quebra (é o que torna um "+DPS" falso), 2º o DPS, 3º resistência que cruza o cap,
 * 4º vida, 5º ES, 6º a maior variação de resistência restante.
 */
function sealLines(dps: Delta, life: Delta, es: Delta, resists: ResistDelta[], breaks: Breakage[], skill?: string): string[] {
  const lines: string[] = breaks.map(describeBreak)
  if (typeof dps.diff === 'number' && Math.abs(dps.diff) > EPS) {
    lines.push(dpsLine(dps, gemPt(skill)))
  } else if (dps.after === undefined) {
    lines.push(`dano/s${skill ? ' ' + gemPt(skill) : ''}: sem dado`)
  }
  const crossing = resists.filter((r) => typeof r.diff === 'number' && Math.abs(r.diff) > EPS &&
    (r.missingBefore === 0) !== (r.missingAfter === 0) && !breaks.some((b) => b.kind === 'resist-saiu-do-cap' && b.element === r.element))
  for (const r of crossing) lines.push(resistLine(r) + (r.missingAfter === 0 ? ' (no limite)' : ''))
  if (typeof life.diff === 'number' && Math.abs(life.diff) > EPS) lines.push(`${signed(life.diff)} vida`)
  if (typeof es.diff === 'number' && Math.abs(es.diff) > EPS) lines.push(`${signed(es.diff)} escudo de energia`)
  const rest = resists
    .filter((r) => typeof r.diff === 'number' && Math.abs(r.diff) > EPS && !crossing.includes(r))
    .sort((a, b) => Math.abs(b.diff!) - Math.abs(a.diff!))
  for (const r of rest) lines.push(resistLine(r))
  if (lines.length === 0) lines.push('sem mudança')
  return lines
}

const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })

/** "+12,3% DPS Contagion (1,8 mil→2 mil)": DPS da skill nomeada (calculada pelo PoB como a principal), de quanto para quanto. */
export function dpsLine(d: Delta, skill?: string): string {
  const head = typeof d.pct === 'number' ? `${signed(d.pct, nf1)}%` : signed(d.diff!)
  const range = typeof d.before === 'number' && typeof d.after === 'number' ? ` (${compact.format(d.before)}→${compact.format(d.after)})` : ''
  return `${head} dano/s${skill ? ' ' + skill : ''}${range}`
}

/** "+7% raio (0%→7%)": o sinal diz se soma ou reduz; entre parênteses, de quanto para quanto. */
function resistLine(r: ResistDelta): string {
  return `${signed(r.diff!)}% ${ELEMENT_PT[r.element]} (${nf0.format(r.before!)}%→${nf0.format(r.after!)}%)`
}

/** Linhas no selo perto do item (o ranking mostra todas). */
export const SEAL_LINES = 4

export interface ExtraDelta extends Delta {
  label: string
  /** true = valor menor é melhor (ex.: custo de mana) */
  lowerIsBetter?: boolean
  /** unidade para mostrar: '%' ou '/s' */
  unit?: '%' | '/s'
  /** uma casa decimal (ex.: golpes aguentados) */
  dec?: boolean
}

/** Números a mais, todos do PoB. ESCOLHA DO APP: quais mostrar e a ordem. */
export const EXTRA_STATS: { key: StatKey; label: string; lowerIsBetter?: boolean; unit?: '%' | '/s'; scale?: number; dec?: boolean }[] = [
  { key: 'TotalEHP', label: 'vida efetiva' },
  { key: 'EffectiveMovementSpeedMod', label: 'velocidade de movimento', unit: '%', scale: 100 },
  { key: 'LifeRegenRecovery', label: 'regeneração de vida', unit: '/s' },
  { key: 'StunThreshold', label: 'limite de atordoamento' },
  { key: 'MinMaximumHitTaken', label: 'maior golpe aguentado' },
  // fase 4a: mesma conta da vida efetiva em golpes do alvo (por isso fica depois dela no selo)
  { key: 'TotalNumberOfHits', label: 'golpes do alvo aguentados', dec: true },
  { key: 'SpiritUnreserved', label: 'espírito livre' },
  { key: 'Mana', label: 'mana máxima' },
  { key: 'Armour', label: 'armadura' },
  { key: 'Evasion', label: 'evasão' },
  { key: 'Speed', label: 'velocidade', unit: '/s' },
  { key: 'CritChance', label: 'crítico', unit: '%' },
  { key: 'EffectiveBlockChance', label: 'bloqueio', unit: '%' },
  { key: 'ManaCost', label: 'custo de mana', lowerIsBetter: true },
  { key: 'Str', label: 'Força' },
  { key: 'Dex', label: 'Destreza' },
  { key: 'Int', label: 'Inteligência' }
]

function extraDeltas(before: Stats, after: Stats): ExtraDelta[] {
  return EXTRA_STATS
    .map((x) => {
      const d = delta(x.key, before, after)
      // multiplicador do PoB (1,10 = +10%) vira pontos percentuais
      if (x.scale && typeof d.diff === 'number') d.diff *= x.scale
      return { ...d, label: x.label, lowerIsBetter: x.lowerIsBetter, unit: x.unit, dec: x.dec }
    })
    .filter((d) => typeof d.diff === 'number' && Math.abs(d.diff) > EPS)
}

/** "+120 armadura", "−0,5% crítico"; custo de mana menor vem com ▲ (a seta diz que é bom) */
export function formatExtra(d: ExtraDelta): string {
  const good = d.lowerIsBetter ? d.diff! < 0 : d.diff! > 0
  const n = d.unit === '%' || d.unit === '/s' || d.dec ? signed(d.diff!, nf1) : signed(d.diff!)
  return `${d.lowerIsBetter ? (good ? '▲ ' : '▼ ') : ''}${n}${d.unit === '%' ? '%' : d.unit === '/s' ? '/s' : ''} ${d.label}`
}

function diffsOf(before: Stats, after: Stats): Partial<Record<StatKey, number>> {
  const out: Partial<Record<StatKey, number>> = {}
  for (const k of Object.keys(after) as StatKey[]) {
    const b = before[k], a = after[k]
    if (typeof a === 'number' && typeof b === 'number') out[k] = a - b
  }
  return out
}

/** Veredito: com a nota (fase 4b) a cor vem dela; quem quebra algo continua "pior"; sem nota, o veredito antigo. */
function verdictComNota(n: Nota, old: Verdict, breaks: Breakage[]): Verdict {
  if (breaks.length > 0 || typeof n.valor !== 'number') return old
  if (n.valor > NOTA_EPS) return 'melhor'
  if (n.valor < -NOTA_EPS) return 'pior'
  return old === 'sem-dado' ? 'igual' : old
}
/** variação de nota que conta como "mudou" (em %) */
const NOTA_EPS = 0.05

/**
 * A nota do app entre dois estados do PoB (antes e depois de trocar uma peça). Uma conta só para o Ctrl+C, a busca
 * por peso no trade e o ranking dos anúncios (fase 11), para os números baterem.
 * E2: a defesa da nota é a medida escolhida (o motor manda 'Defesa'; sem ela, os golpes).
 */
export function notaEntre(before: Stats, after: Stats, pesos: Pesos): Nota {
  const dps = delta('CombinedDPS', before, after)
  const defesa = typeof before.Defesa === 'number' && typeof after.Defesa === 'number' ? delta('Defesa', before, after) : delta('TotalNumberOfHits', before, after)
  return notaDe(dps, defesa, pesos)
}

export function evaluate(r: CompareResult, pesos: Pesos = pesosDe('equilibrio', 50)): ItemEvaluation {
  const slots = r.slots.map((s): SlotEvaluation => {
    const dps = delta('CombinedDPS', r.before, s.after)
    const golpes = delta('TotalNumberOfHits', r.before, s.after)
    const life = delta('Life', r.before, s.after)
    const es = delta('EnergyShield', r.before, s.after)
    const resists = ELEMENTS.map((el) => resistDelta(el, r.before, s.after))
    const breaks = findBreaks(r, s)
    const extras = extraDeltas(r.before, s.after)
    const mainName = r.mainSkillBefore?.name
    const main = sealLines(dps, life, es, resists, breaks, mainName)
    // DPS por skill: a principal e as que a pessoa marcou para acompanhar (mostradas logo abaixo do nome do item).
    const skills: SkillDps[] = [{ name: mainName, main: true, ...dps }]
    const tracked = Array.isArray(r.tracked) ? r.tracked : []
    const after = Array.isArray(s.trackedAfter) ? s.trackedAfter : []
    tracked.forEach((t, i) => {
      if (!t.name || t.name === mainName) return
      const a = after[i]?.dps
      const d: SkillDps = { name: t.name, main: false, key: 'CombinedDPS', before: t.before, after: a }
      if (typeof a === 'number' && typeof t.before === 'number') {
        d.diff = a - t.before
        if (t.before !== 0) d.pct = (d.diff / Math.abs(t.before)) * 100
      }
      skills.push(d)
    })
    // Tudo que soma ou reduz contra o equipado: principais + números a mais. Linha que não muda não entra.
    const rest = extras.map(formatExtra)
    const changes = main[0] === 'sem mudança' && rest.length > 0 ? rest : [...main, ...rest]
    const seal = changes.slice(0, SEAL_LINES)
    const nota = notaEntre(r.before, s.after, pesos)
    return {
      slot: s.slot,
      current: s.current,
      dps, life, es, resists, breaks, extras, golpes, nota,
      usability: usability(r, s),
      verdict: verdictComNota(nota, verdictOf([dps, life, es, ...resists, delta('EffectiveMovementSpeedMod', r.before, s.after)], breaks), breaks),
      diffs: diffsOf(r.before, s.after),
      seal,
      changes,
      skills
    }
  })
  return { item: r.item, mainSkill: r.mainSkillBefore?.name, slots }
}
