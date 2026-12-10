// Fase 9: ranking de atributos pelo tier do mod. Roda num motor SEPARADO (como o ranking de gemas): o Ctrl+C não espera.
import type { EngineCommands } from '@shared/engine'
import { modRows, sortRows, type ModCatalogMod, type ModRankProgress, type ModRankResult, type ModRankSlot } from '@shared/modRank'
import type { Pesos } from '@shared/nota'

type Req = <K extends keyof EngineCommands>(cmd: K, params: EngineCommands[K]['params']) => Promise<EngineCommands[K]['result']>
const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])

export interface ModRankOptions {
  /** teto do nível do mod; ausente = nível do personagem */
  level?: number
  pesos: Pesos
  /** fase 10: skills X e Y (grupo e ativa do PoB); o dano de cada uma sai em dpsSkills */
  tracks?: { group: number; active: number }[]
  /** mods por pedido ao motor (barra de progresso e cancelar entre eles) */
  chunk?: number
  onProgress?(p: ModRankProgress): void
  cancelled?(): boolean
}

export async function rankMods(req: Req, opt: ModRankOptions): Promise<ModRankResult> {
  const t0 = Date.now()
  const cat = await req('mod_catalog', opt.level ? { level: opt.level } : {})
  const slots = arr(cat.slots).map((s) => ({ ...s, mods: arr<ModCatalogMod>(s.mods).map((m) => ({ ...m, lines: arr(m.lines), test: arr(m.test) })) }))
  const total = slots.reduce((n, s) => n + s.mods.length, 0)
  const chunk = opt.chunk ?? 20
  const out: ModRankSlot[] = []
  let done = 0
  let base: ModRankResult['base']
  let cancelled = false
  const tCalc = Date.now()
  for (const s of slots) {
    if (!s.mods.length) continue
    if (opt.cancelled?.()) { cancelled = true; break }
    const rows: ModRankSlot['rows'] = []
    for (let i = 0; i < s.mods.length; i += chunk) {
      if (opt.cancelled?.()) { cancelled = true; break }
      const part = s.mods.slice(i, i + chunk)
      const per = done > 0 ? (Date.now() - tCalc) / done : undefined
      opt.onProgress?.({ phase: `testando os mods de ${s.slot}`, done, total, etaSec: per !== undefined ? Math.round((per * (total - done)) / 1000) : undefined })
      const g = await req('mod_gains', { slot: s.slot, base: true, mods: part.map((m) => ({ id: m.id, lines: m.test })), ...(opt.tracks?.length ? { tracks: opt.tracks } : {}) })
      const before = g.before ?? {}
      if (!base) base = { dps: before.CombinedDPS, golpes: before.TotalNumberOfHits }
      rows.push(...modRows(s.slot, part, { ...g, mods: arr(g.mods) }, before, opt.pesos, arr(g.beforeDps)))
      done += part.length
    }
    out.push({ slot: s.slot, item: s.item, baseName: s.baseName, rows: sortRows(rows) })
    if (cancelled) break
  }
  opt.onProgress?.({ phase: 'pronto', done: total, total })
  return { level: cat.level, characterLevel: cat.characterLevel, slots: out, pesos: opt.pesos, base, cancelled: cancelled || undefined, seconds: (Date.now() - t0) / 1000 }
}
