// Fase 9: ranking de atributos pelo tier do mod (escolha do Leandro em 10/12/2026).
// Fonte dos mods: dados do jogo que o PoB traz (Data/ModItem.lua). Para cada slot, os prefixos e sufixos que nascem
// na base do item equipado; de cada grupo, o de maior nível que cabe no nível escolhido, no topo da faixa.
// O ganho é do PoB: o item do slot com a linha a mais, calculado no lugar (como o editor de itens do PoB).
// A nota usa a mesma fórmula e o mesmo objetivo da fase 4b.
import type { Stats } from './engine'
import { notaDe, type Nota, type Pesos } from './nota'

export interface ModCatalogMod {
  id: string
  group: string
  type: 'Prefix' | 'Suffix'
  affix?: string
  /** nível do mod (o item precisa ter esse nível) */
  level: number
  /** texto do jogo com a faixa, ex.: "+(13-16) to Strength" */
  lines: string[]
  /** a linha testada (topo da faixa), ex.: "+16 to Strength" */
  test: string[]
  tags?: string[]
}
export interface ModCatalogSlot { slot: string; item?: string; baseName?: string; mods: ModCatalogMod[] }
export interface ModCatalog { level: number; characterLevel?: number; slots: ModCatalogSlot[] }
export interface ModGainsResult {
  slot: string
  before?: Stats
  /** fase 10: dano por segundo de cada skill escolhida (X, Y); false = sem dado */
  beforeDps?: (number | false)[]
  mods: { id: string; after?: Stats; dps?: (number | false)[]; unsupported?: string[]; error?: string }[]
}

export interface ModRankProgress { phase: string; done: number; total: number; etaSec?: number }

/** outras variações que a linha mostra (números do PoB), na ordem */
export const MOD_EXTRAS: { key: keyof Stats & string; label: string; pts?: boolean }[] = [
  { key: 'Life', label: 'vida' }, { key: 'EnergyShield', label: 'escudo de energia' }, { key: 'Mana', label: 'mana' },
  { key: 'Spirit', label: 'espírito' }, { key: 'Armour', label: 'armadura' }, { key: 'Evasion', label: 'evasão' },
  { key: 'FireResist', label: 'res. fogo', pts: true }, { key: 'ColdResist', label: 'res. frio', pts: true },
  { key: 'LightningResist', label: 'res. raio', pts: true }, { key: 'ChaosResist', label: 'res. caos', pts: true },
  { key: 'EffectiveMovementSpeedMod', label: 'velocidade de movimento' },
  // resistência já no limite: o PoB guarda o que passa dele (serve para penalidade e maldição, não muda os golpes)
  { key: 'FireResistOverCap', label: 'res. fogo acima do limite', pts: true }, { key: 'ColdResistOverCap', label: 'res. frio acima do limite', pts: true },
  { key: 'LightningResistOverCap', label: 'res. raio acima do limite', pts: true }, { key: 'ChaosResistOverCap', label: 'res. caos acima do limite', pts: true }
]

export interface ModRow {
  slot: string
  id: string
  group: string
  type: 'Prefix' | 'Suffix'
  level: number
  lines: string[]
  test: string[]
  /** variação % do dano por segundo e dos golpes aguentados; ausente = sem dado */
  dps?: number
  /** fase 10: variação % do dano de cada skill escolhida (X, Y) */
  dpsSkills?: (number | undefined)[]
  golpes?: number
  nota: Nota
  /** a linha testada em português (trade oficial); sem par = texto em inglês com "(en)" */
  testPt?: string[]
  /** outras mudanças, já em texto */
  extras: string[]
  /** linhas que o PoB não entende: o ganho delas é "sem dado" */
  unsupported: string[]
  error?: string
}

export interface ModRankSlot { slot: string; item?: string; baseName?: string; rows: ModRow[] }
export interface ModRankResult {
  level: number
  characterLevel?: number
  slots: ModRankSlot[]
  pesos: Pesos
  /** antes de qualquer mod: dano por segundo e golpes aguentados (PoB) */
  base?: { dps?: number; golpes?: number }
  cancelled?: boolean
  seconds: number
}

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
export function pctDe(before?: number, after?: number): number | undefined {
  if (!fin(before) || !fin(after) || before <= 0) return undefined
  return ((after - before) / before) * 100
}

const nf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const nf1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
export function extraTxt(e: (typeof MOD_EXTRAS)[number], d: number): string {
  const s = d > 0 ? '+' : '−'
  if (e.key === 'EffectiveMovementSpeedMod') return `${s}${nf1.format(Math.abs(d) * 100)}% ${e.label}`
  return `${s}${(e.pts ? nf1 : nf).format(Math.abs(d))}${e.pts ? ' pts' : ''} ${e.label}`
}

/** linhas de um slot: ganho de cada mod (PoB) e a nota pelo objetivo */
export function modRows(slot: string, mods: ModCatalogMod[], g: ModGainsResult, before: Stats, pesos: Pesos, beforeDps: (number | false)[] = []): ModRow[] {
  const byId = new Map(g.mods.map((m) => [m.id, m]))
  return mods.map((m) => {
    const r = byId.get(m.id)
    const a = r?.after
    const unsupported = r?.unsupported ?? []
    // linha que o PoB não entende: o número dela não entra (sem dado), mesmo que outra linha do mod mude algo
    const semDado = !a || unsupported.length > 0
    const dps = semDado ? undefined : pctDe(before.CombinedDPS, a.CombinedDPS)
    const golpes = semDado ? undefined : pctDe(before.TotalNumberOfHits, a.TotalNumberOfHits)
    const defesa = semDado ? undefined : typeof before.Defesa === 'number' ? pctDe(before.Defesa, a.Defesa) : golpes
    const ds = Array.isArray(r?.dps) ? r.dps : []
    const dpsSkills = beforeDps.length ? beforeDps.map((b, i) => (semDado || typeof b !== 'number' || typeof ds[i] !== 'number' ? undefined : pctDe(b, ds[i] as number))) : undefined
    const extras: string[] = []
    if (a && !semDado) {
      for (const e of MOD_EXTRAS) {
        const d = fin(a[e.key]) && fin(before[e.key]) ? a[e.key]! - before[e.key]! : 0
        if (Math.abs(d) > 1e-6) extras.push(extraTxt(e, d))
      }
      // outros números do PoB que mudaram (ex.: regeneração de vida): contados, para não cair em "sem mudança"
      const vistos = new Set<string>([...MOD_EXTRAS.map((e) => e.key), 'CombinedDPS', 'TotalNumberOfHits'])
      const outros = Object.keys({ ...before, ...a }).filter((k) => !vistos.has(k) && (before as Record<string, number>)[k] !== (a as Record<string, number>)[k]).length
      if (outros && dps === undefined || outros && Math.abs(dps ?? 0) < SEM_EFEITO && Math.abs(golpes ?? 0) < SEM_EFEITO && !extras.length) extras.push(`muda ${outros} outro(s) número(s) do PoB`)
    }
    return {
      slot, id: m.id, group: m.group, type: m.type, level: m.level, lines: m.lines, test: m.test,
      dps, dpsSkills, golpes, nota: notaDe({ key: 'CombinedDPS', pct: dps }, { key: 'Defesa', pct: defesa }, pesos),
      extras, unsupported, error: r?.error
    }
  })
}

const notaVal = (r: ModRow) => (fin(r.nota.valor) ? r.nota.valor : -Infinity)
/** do maior para o menor; sem dado no fim; empate pelo nome do grupo (ordem estável) */
export function sortRows(rows: ModRow[]): ModRow[] {
  return [...rows].sort((a, b) => notaVal(b) - notaVal(a) || a.group.localeCompare(b.group) || a.slot.localeCompare(b.slot))
}

/** ganho que a tela trata como "sem efeito no cálculo do PoB" (os dois números parados) */
export const SEM_EFEITO = 0.05
export function semEfeito(r: ModRow): boolean {
  return !r.unsupported.length && !r.error && Math.abs(r.dps ?? 0) < SEM_EFEITO && Math.abs(r.golpes ?? 0) < SEM_EFEITO && !r.extras.length
}

/** faixa do tier a partir do texto do jogo: "+(13-16) to Strength" -> "13 a 16" (uma por valor) */
export function faixas(lines: string[]): string[] {
  const out: string[] = []
  for (const l of lines) for (const m of l.matchAll(/\((-?[\d.]+)-(-?[\d.]+)\)/g)) out.push(`${m[1]!.replace('.', ',')} a ${m[2]!.replace('.', ',')}`)
  return out
}

/**
 * "Melhores de todos": o mesmo mod (grupo e linha testada) em várias partes vira uma linha só, com a nota da parte
 * onde rende mais; `onde` lista as partes, da que rende mais para a que rende menos. Entrada já ordenada.
 */
export function juntarSlots(sorted: ModRow[]): (ModRow & { onde: string[] })[] {
  const out: (ModRow & { onde: string[] })[] = []
  const byKey = new Map<string, ModRow & { onde: string[] }>()
  for (const r of sorted) {
    const k = r.group + '|' + r.test.join('|')
    const cur = byKey.get(k)
    if (cur) cur.onde.push(r.slot)
    else {
      const row = { ...r, onde: [r.slot] }
      byKey.set(k, row)
      out.push(row)
    }
  }
  return out
}
