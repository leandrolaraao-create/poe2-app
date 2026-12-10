// Fase 15d: suportes e mods de item automáticos para a habilidade X, com as metas e a nota da árvore automática.
// Ordem: (1) suportes da X, um por vez (do zero ou completando o grupo); (2) mods dos moldes de item, um por vez, no
// item onde mais ajudam. O molde é um item raro na MESMA base do item equipado (implícitas, qualidade e runas dele),
// com os mods do jogo que nascem na base, o tier mais alto que cabe no nível escolhido. Sem preço (fase 6 em stand by).
// Estimativa gulosa: um por vez não garante o melhor conjunto possível.
import type { TreeMetas } from './montar'

export interface AutoMetas extends TreeMetas { /** requisitos de atributo das gemas e itens contam como meta */ req?: boolean }
export interface SupportPrepare { /** a habilidade X vem de um item: o app não mexe */ fromItem?: boolean; removed: { id: string; name: string }[] | Record<string, never>; supports: number }
export interface SupportStep {
  done: boolean; reason?: string; id?: string; name?: string; level?: number; modo?: 'meta' | 'nota'; nota?: number; candidates?: number; metaFalta?: boolean
  after?: Record<string, number>; dps?: (number | false)[] | Record<string, never>
}
export interface ItemPrepare {
  slots: string[] | Record<string, never>; skipped: { slot: string; reason: string; item?: string }[] | Record<string, never>
  after: Record<string, number>; dps: (number | false)[] | Record<string, never>
}
export interface ItemStep {
  done: boolean; reason?: string; slot?: string; modId?: string; list?: 'prefixes' | 'suffixes'; affix?: string; level?: number; lines?: string[] | Record<string, never>
  modo?: 'meta' | 'nota'; nota?: number; candidates?: number; evals?: number; metaFalta?: boolean
  after?: Record<string, number>; dps?: (number | false)[] | Record<string, never>
}
export interface MoldMod { list: 'prefixes' | 'suffixes'; modId: string; range?: number; affix?: string; level?: number; lines: string[]; linesPt?: string[] }
export interface Mold { slot: string; baseName: string; raw: string; mods: MoldMod[] }

export interface AutoParams {
  tracks: { group: number; active: number }[]
  pesos: { dano: number; defesa: number }
  metas: AutoMetas
  /** suportes: quantos (0 = não mexe), do zero ou completando, tier máximo */
  supports?: { slots: number; keep?: boolean; supportLevel?: number; /** 15e: suportes travados, ficam mesmo do zero */ keepIds?: string[] }
  /** itens: partes para moldar (vazio = não mexe), teto do nível dos mods, faixa (0,5 = meio; 1 = topo) */
  items?: { slots: string[]; level?: number; range?: number }
}
export interface AutoSupPasso { id: string; name: string; level?: number; modo: 'meta' | 'nota'; nota?: number; after: Record<string, number>; dps: (number | false)[] }
export interface AutoItemPasso { slot: string; modId: string; list: 'prefixes' | 'suffixes'; affix?: string; level?: number; lines: string[]; linesPt?: string[]; modo: 'meta' | 'nota'; nota?: number; after: Record<string, number>; dps: (number | false)[] }
export interface AutoResult {
  suportes?: { removed: { id: string; name: string }[]; passos: AutoSupPasso[]; motivo: string; slots: number }
  itens?: { skipped: { slot: string; reason: string; item?: string }[]; slots: string[]; vazio: { after: Record<string, number>; dps: (number | false)[] }; passos: AutoItemPasso[]; motivo: string; molds: Mold[]; calculos: number }
  metaFalta: boolean
  cancelled?: boolean
}
export interface Req {
  (cmd: 'support_auto_prepare', p: { tracks: AutoParams['tracks']; keep?: boolean; keepIds?: string[] }): Promise<SupportPrepare>
  (cmd: 'support_auto_step', p: { tracks: AutoParams['tracks']; metas: AutoMetas; pesos: AutoParams['pesos']; slots: number; supportLevel?: number }): Promise<SupportStep>
  (cmd: 'item_auto_prepare', p: { tracks: AutoParams['tracks']; slots: string[] }): Promise<ItemPrepare>
  (cmd: 'item_auto_step', p: { tracks: AutoParams['tracks']; metas: AutoMetas; pesos: AutoParams['pesos']; level?: number; range?: number; maxEval?: number }): Promise<ItemStep>
  (cmd: 'item_molds', p: Record<string, never>): Promise<{ molds: Mold[] | Record<string, never> }>
}
const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])
/** 3 prefixos + 3 sufixos por parte, no máximo 10 partes */
const MAX_MODS = 60

export async function runAuto(req: Req, p: AutoParams, onProgress?: (r: { fase: string; passos: number; total: number }) => void, cancelled?: () => boolean): Promise<AutoResult> {
  const res: AutoResult = { metaFalta: false }
  const parar = () => { if (cancelled?.()) { res.cancelled = true; return true } return false }
  const base = { tracks: p.tracks, metas: p.metas, pesos: p.pesos }
  const slots = Math.max(0, Math.min(5, Math.floor(p.supports?.slots ?? 0)))
  if (slots > 0 && p.tracks.length) {
    const prep = await req('support_auto_prepare', { tracks: p.tracks, keep: p.supports?.keep, keepIds: p.supports?.keepIds })
    const s = (res.suportes = { removed: arr(prep.removed), passos: [] as AutoSupPasso[], motivo: prep.fromItem ? 'a habilidade vem de um item' : 'fez o número pedido', slots })
    for (let n = prep.supports; n < slots && !prep.fromItem; n++) {
      if (parar()) { s.motivo = 'cancelado'; break }
      onProgress?.({ fase: 'suportes', passos: n, total: slots })
      const st = await req('support_auto_step', { ...base, slots, supportLevel: p.supports?.supportLevel })
      if (st.done || !st.id) { s.motivo = st.reason ?? 'parou'; res.metaFalta = !!st.metaFalta; break }
      s.passos.push({ id: st.id, name: st.name ?? st.id, level: st.level, modo: st.modo ?? 'nota', nota: st.nota, after: st.after ?? {}, dps: arr(st.dps) })
      res.metaFalta = !!st.metaFalta
    }
  }
  const want = p.items?.slots ?? []
  if (want.length && !res.cancelled) {
    const prep = await req('item_auto_prepare', { tracks: p.tracks, slots: want })
    const it: NonNullable<AutoResult['itens']> = (res.itens = { skipped: arr(prep.skipped), slots: arr(prep.slots), vazio: { after: prep.after, dps: arr(prep.dps) }, passos: [], motivo: 'sem parte para moldar', molds: [], calculos: 0 })
    if (it.slots.length) it.motivo = 'os moldes estão cheios'
    while (it.slots.length && it.passos.length < Math.min(MAX_MODS, it.slots.length * 6)) {
      if (parar()) { it.motivo = 'cancelado'; break }
      onProgress?.({ fase: 'itens', passos: it.passos.length, total: it.slots.length * 6 })
      const st = await req('item_auto_step', { ...base, level: p.items?.level, range: p.items?.range })
      if (st.done || !st.slot || !st.modId || !st.list) { it.motivo = st.reason ?? 'parou'; res.metaFalta = !!st.metaFalta; break }
      it.calculos += st.evals ?? 0
      it.passos.push({ slot: st.slot, modId: st.modId, list: st.list, affix: st.affix, level: st.level, lines: arr(st.lines), modo: st.modo ?? 'nota', nota: st.nota, after: st.after ?? {}, dps: arr(st.dps) })
      res.metaFalta = !!st.metaFalta
    }
    it.molds = arr((await req('item_molds', {})).molds)
  }
  return res
}
