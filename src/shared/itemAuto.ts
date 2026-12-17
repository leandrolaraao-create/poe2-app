// Fase 15d: suportes e mods de item automáticos para a habilidade X, com as metas e a nota da árvore automática.
// Ordem: (1) suportes da X, um por vez (do zero ou completando o grupo); (2) mods dos moldes de item, um por vez, no
// item onde mais ajudam. O molde é um item raro na MESMA base do item equipado (implícitas, qualidade e runas dele),
// com os mods do jogo que nascem na base, o tier mais alto que cabe no nível escolhido. Sem preço (fase 6 em stand by).
// Estimativa gulosa: um por vez não garante o melhor conjunto possível.
// 15f (11/12): entre os suportes e os moldes, os únicos (e joias únicas nos encaixes pegos da árvore), um por vez, contra
// o item que está na parte. A parte que recebe um único não é moldada depois (único fica).
// 15h (11/12): depois dos suportes da X, as skills de apoio (auras, heralds, maldições, marcas, buffs) e os suportes
// delas, um por vez. Travas: spirit, mana, X ligada, até 5 suportes por grupo, requisito de atributo (meta).
import type { TreeMetas } from './montar'

export interface AutoMetas extends TreeMetas { /** requisitos de atributo das gemas e itens contam como meta */ req?: boolean }
export interface SupportPrepare { /** a habilidade X vem de um item: o app não mexe */ fromItem?: boolean; removed: { id: string; name: string }[] | Record<string, never>; supports: number }
export interface SupportStep {
  done: boolean; reason?: string; id?: string; name?: string; level?: number; modo?: 'meta' | 'nota'; nota?: number; candidates?: number; metaFalta?: boolean
  /** E5c: suporte de linhagem (sem preço) */ linhagem?: boolean
  after?: Record<string, number>; dps?: (number | false)[] | Record<string, never>
}
/** E5c: troca de tier na mesma família (ex.: Zenith I -> Zenith II) */
export interface SupportTroca { de: string; deNome: string; id: string; name: string; level?: number; nota?: number }
export interface ItemPrepare {
  slots: string[] | Record<string, never>; skipped: { slot: string; reason: string; item?: string }[] | Record<string, never>
  after: Record<string, number>; dps: (number | false)[] | Record<string, never>
}
export interface ItemStep {
  done: boolean; reason?: string; slot?: string; modId?: string; list?: 'prefixes' | 'suffixes'; affix?: string; level?: number; lines?: string[] | Record<string, never>
  modo?: 'meta' | 'nota'; nota?: number; candidates?: number; evals?: number; metaFalta?: boolean
  after?: Record<string, number>; dps?: (number | false)[] | Record<string, never>
}
export interface UniquePrepare { slots: string[] | Record<string, never>; uniques: number }
/** E5b: modo dos únicos (Leandro 13/12): livre, sem únicos novos, ou todos menos os proibidos */
export type ModoUnicos = 'livre' | 'sem' | 'proibidos'
export interface UniqueCusto { medidos: number; total: number; melhores: { slot: string; name: string; nota: number; dano?: number; defesa?: number; spirit?: number }[] | Record<string, never> }
export interface UniqueStep {
  done: boolean; reason?: string; slot?: string; name?: string; baseName?: string; raw?: string; lines?: string[] | Record<string, never>; antes?: string; level?: number
  modo?: 'meta' | 'nota'; nota?: number; prevista?: number; candidates?: number; evals?: number; metaFalta?: boolean
  after?: Record<string, number>; dps?: (number | false)[] | Record<string, never>
}
export interface BuffPrepare { desligados: { group: number; name: string }[] | Record<string, never>; mantidos: number; /** spirit livre depois de desligar os grupos (antes dos passos) */ spiritLivre?: number }
export interface BuffStep {
  done: boolean; reason?: string; tipo?: 'skill' | 'suporte'; id?: string; name?: string; level?: number; grupo?: string; persistente?: boolean
  modo?: 'meta' | 'nota'; nota?: number; candidates?: number; evals?: number; metaFalta?: boolean
  after?: Record<string, number>; dps?: (number | false)[] | Record<string, never>
}
export interface BuffGrupo { id?: string; name?: string; level?: number; persistente: boolean; tags?: string; supports: { id: string; name: string; level?: number }[] | Record<string, never> }
export interface UniquePosto { slot: string; name: string; raw: string; lines: string[] | Record<string, never> }
export interface MoldMod { list: 'prefixes' | 'suffixes'; modId: string; range?: number; affix?: string; level?: number; lines: string[]; linesPt?: string[] }
export interface Mold { slot: string; baseName: string; raw: string; mods: MoldMod[] }

export interface AutoParams {
  tracks: { group: number; active: number }[]
  pesos: { dano: number; defesa: number }
  metas: AutoMetas
  /** suportes: quantos (0 = não mexe), do zero ou completando, tier máximo */
  supports?: { slots: number; keep?: boolean; supportLevel?: number; /** 15e: suportes travados, ficam mesmo do zero */ keepIds?: string[]; /** E5c: suportes de linhagem entram (sem preço) */ linhagem?: boolean; /** E5c: trocar o suporte por um tier mais alto da mesma família */ subirTier?: boolean; /** 0.1.80: só suportes que o PoB calcula por inteiro (sem stat do jogo sem cálculo) */ soComDado?: boolean }
  /** itens: partes para moldar (vazio = não mexe), teto do nível dos mods, faixa (0,5 = meio; 1 = topo) */
  items?: { slots: string[]; level?: number; range?: number }
  /** 15h: skills de apoio; maxSkills vazio = sem teto (para quando nada mais ajuda) */
  buffs?: { on: boolean; keep?: boolean; maxSkills?: number; supportLevel?: number; /** E5b: skills travadas (gema de pacote) ficam */ keepIds?: string[] }
  /** 15f: únicos nas partes (e joias únicas nos encaixes pegos), nível exigido até `level`, faixa como nos moldes */
  uniques?: { slots: string[]; jewels?: boolean; level?: number; range?: number; /** manter os únicos que a build já tem */ keep?: boolean; modo?: ModoUnicos; proibidos?: string[]; /** medir quanto a restrição custa */ custo?: boolean }
}
export interface AutoUniPasso { slot: string; name: string; baseName?: string; lines: string[]; linesPt?: string[]; antes?: string; level?: number; modo: 'meta' | 'nota'; nota?: number; prevista?: number; after: Record<string, number>; dps: (number | false)[] }
export interface AutoSupPasso { id: string; name: string; level?: number; modo: 'meta' | 'nota'; nota?: number; linhagem?: boolean; after: Record<string, number>; dps: (number | false)[] }
export interface AutoBuffPasso { tipo: 'skill' | 'suporte'; id: string; name: string; level?: number; grupo?: string; persistente?: boolean; modo: 'meta' | 'nota'; nota?: number; after: Record<string, number>; dps: (number | false)[] }
export interface AutoItemPasso { slot: string; modId: string; list: 'prefixes' | 'suffixes'; affix?: string; level?: number; lines: string[]; linesPt?: string[]; modo: 'meta' | 'nota'; nota?: number; after: Record<string, number>; dps: (number | false)[] }
export interface AutoResult {
  suportes?: { removed: { id: string; name: string }[]; passos: AutoSupPasso[]; motivo: string; slots: number; /** E5c */ trocasTier?: SupportTroca[]
    /** E5c: linhagem que trava os outros encaixes: os conjuntos medidos (o 1º é o guloso) e o escolhido */ linhagemSozinha?: { tentativas: { suportes: string[]; nota?: number }[]; escolhida: number }; /** E5c: suportes da X que rendem 0 no PoB */ zero?: { id: string; name: string }[]; fim?: { after: Record<string, number>; dps: (number | false)[] } }
  apoio?: { desligados: { group: number; name: string }[]; mantidos: number; passos: AutoBuffPasso[]; motivo: string; grupos: BuffGrupo[]; spiritAntes?: number; spiritLivre?: number; calculos: number }
  unicos?: { slots: string[]; candidatos: number; passos: AutoUniPasso[]; motivo: string; postos: UniquePosto[]; calculos: number; modo?: ModoUnicos; proibidos?: number; custo?: { medidos: number; total: number; melhores: { slot: string; name: string; nota: number; dano?: number; defesa?: number; spirit?: number }[] } }
  itens?: { skipped: { slot: string; reason: string; item?: string }[]; slots: string[]; vazio: { after: Record<string, number>; dps: (number | false)[] }; passos: AutoItemPasso[]; motivo: string; molds: Mold[]; calculos: number }
  metaFalta: boolean
  cancelled?: boolean
}
export interface Req {
  (cmd: 'support_auto_prepare', p: { tracks: AutoParams['tracks']; keep?: boolean; keepIds?: string[] }): Promise<SupportPrepare>
  (cmd: 'support_auto_step', p: { tracks: AutoParams['tracks']; metas: AutoMetas; pesos: AutoParams['pesos']; slots: number; supportLevel?: number; linhagem?: boolean; proibidos?: string[]; soComDado?: boolean }): Promise<SupportStep>
  (cmd: 'support_upgrade', p: { tracks: AutoParams['tracks']; metas: AutoMetas; pesos: AutoParams['pesos']; supportLevel?: number; keepIds?: string[] }): Promise<{ trocas: SupportTroca[] | Record<string, never>; after?: Record<string, number>; dps?: (number | false)[] | Record<string, never> }>
  (cmd: 'support_zero', p: { tracks: AutoParams['tracks'] }): Promise<{ zero: { id: string; name: string }[] | Record<string, never> }>
  (cmd: 'support_snapshot', p: { tracks: AutoParams['tracks'] }): Promise<{ id: number }>
  (cmd: 'support_restore', p: { tracks: AutoParams['tracks']; id: number }): Promise<{ ok: boolean }>
  (cmd: 'tree_measure', p: { tracks: AutoParams['tracks']; pesos: AutoParams['pesos']; metas: AutoMetas; ref?: { Foco?: number; Defesa?: number } }): Promise<{ nota?: number; falta?: number; Foco?: number; Defesa?: number }>
  (cmd: 'item_auto_prepare', p: { tracks: AutoParams['tracks']; slots: string[] }): Promise<ItemPrepare>
  (cmd: 'item_auto_step', p: { tracks: AutoParams['tracks']; metas: AutoMetas; pesos: AutoParams['pesos']; level?: number; range?: number; maxEval?: number }): Promise<ItemStep>
  (cmd: 'item_molds', p: Record<string, never>): Promise<{ molds: Mold[] | Record<string, never> }>
  (cmd: 'unique_auto_prepare', p: { slots: string[]; jewels?: boolean; range?: number; keepUniques?: boolean; modo?: ModoUnicos; proibidos?: string[] }): Promise<UniquePrepare>
  (cmd: 'unique_custo', p: { tracks: AutoParams['tracks']; metas: AutoMetas; pesos: AutoParams['pesos']; level?: number; maxEval?: number }): Promise<UniqueCusto>
  (cmd: 'unique_auto_step', p: { tracks: AutoParams['tracks']; metas: AutoMetas; pesos: AutoParams['pesos']; level?: number; maxEval?: number }): Promise<UniqueStep>
  (cmd: 'buff_auto_prepare', p: { tracks: AutoParams['tracks']; keep?: boolean; keepIds?: string[] }): Promise<BuffPrepare>
  (cmd: 'buff_auto_step', p: { tracks: AutoParams['tracks']; metas: AutoMetas; pesos: AutoParams['pesos']; maxSkills?: number; supportLevel?: number }): Promise<BuffStep>
  (cmd: 'buff_list', p: Record<string, never>): Promise<{ grupos: BuffGrupo[] | Record<string, never>; spiritLivre?: number }>
  (cmd: 'unique_list', p: Record<string, never>): Promise<{ uniques: UniquePosto[] | Record<string, never> }>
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
    const s: NonNullable<AutoResult['suportes']> = (res.suportes = { removed: arr(prep.removed), passos: [] as AutoSupPasso[], motivo: prep.fromItem ? 'a habilidade vem de um item' : 'fez o número pedido', slots })
    const guloso = async (proibidos: string[]) => {
      const g = { passos: [] as AutoSupPasso[], motivo: s.motivo, metaFalta: false }
      for (let n = prep.supports; n < slots && !prep.fromItem; n++) {
        if (parar()) { g.motivo = 'cancelado'; break }
        onProgress?.({ fase: 'suportes', passos: n, total: slots })
        const st = await req('support_auto_step', { ...base, slots, supportLevel: p.supports?.supportLevel, linhagem: p.supports?.linhagem, proibidos, soComDado: p.supports?.soComDado })
        if (st.done || !st.id) { g.motivo = st.reason ?? 'parou'; g.metaFalta = !!st.metaFalta; break }
        g.passos.push({ id: st.id, name: st.name ?? st.id, level: st.level, modo: st.modo ?? 'nota', nota: st.nota, linhagem: st.linhagem, after: st.after ?? {}, dps: arr(st.dps) })
        g.metaFalta = !!st.metaFalta
      }
      return g
    }
    const snap0 = prep.fromItem ? undefined : await req('support_snapshot', { tracks: p.tracks })
    const m0 = snap0 ? await req('tree_measure', { tracks: p.tracks, pesos: p.pesos, metas: p.metas }) : undefined
    let ga = await guloso([])
    // E5c: um suporte de linhagem que só rende sozinho (ex.: Uhtred's Exodus, "desde que nenhum outro suporte apoie")
    // trava os outros encaixes. Se a linhagem entrou e sobrou encaixe, mede também o conjunto sem ela e fica o melhor
    // (primeiro a meta, depois a nota, as duas contra a mesma partida).
    // A família do Uhtred tem 3 (nenhum, exatamente 1 e exatamente 2 outros suportes): até 3 tentativas, cada uma sem as
    // linhagens que pararam a anterior.
    if (snap0 && m0) {
      const ref = { Foco: m0.Foco, Defesa: m0.Defesa }
      const medir = () => req('tree_measure', { tracks: p.tracks, pesos: p.pesos, metas: p.metas, ref })
      const melhor = (x: { falta?: number; nota?: number }, y: { falta?: number; nota?: number }) =>
        (x.falta ?? 0) < (y.falta ?? 0) - 1e-9 || (Math.abs((x.falta ?? 0) - (y.falta ?? 0)) <= 1e-9 && (x.nota ?? -Infinity) > (y.nota ?? -Infinity))
      const proib: string[] = []
      const tentativas: { suportes: string[]; nota?: number; falta?: number; snap: number; g: typeof ga }[] = []
      let atual = ga
      for (let tent = 0; tent < 4 && !parar(); tent++) {
        const m = await medir()
        tentativas.push({ suportes: atual.passos.map((x) => x.name), nota: m.nota, falta: m.falta, snap: (await req('support_snapshot', { tracks: p.tracks })).id, g: atual })
        const lin = atual.passos.filter((x) => x.linhagem && !proib.includes(x.id))
        if (tent === 3 || !lin.length || prep.supports + atual.passos.length >= slots) break
        proib.push(...lin.map((x) => x.id))
        await req('support_restore', { tracks: p.tracks, id: snap0.id })
        atual = await guloso([...proib])
      }
      if (tentativas.length > 1) {
        let best = 0
        tentativas.forEach((t, i) => { if (melhor(t, tentativas[best]!)) best = i })
        await req('support_restore', { tracks: p.tracks, id: tentativas[best]!.snap })
        ga = tentativas[best]!.g
        s.linhagemSozinha = { tentativas: tentativas.map((t) => ({ suportes: t.suportes, nota: t.nota })), escolhida: best }
      }
    }
    s.passos = ga.passos
    s.motivo = ga.motivo
    res.metaFalta = ga.metaFalta
    // E5c: depois dos passos, subir o tier dos suportes que ficaram (ex.: os de hoje, mantidos) e avisar os que rendem 0
    if (!prep.fromItem && !parar()) {
      if (p.supports?.subirTier !== false) {
        const u = await req('support_upgrade', { tracks: p.tracks, metas: p.metas, pesos: p.pesos, supportLevel: p.supports?.supportLevel, keepIds: p.supports?.keepIds })
        s.trocasTier = arr(u.trocas)
        if (s.trocasTier.length && u.after) s.fim = { after: u.after, dps: arr(u.dps) }
      }
      s.zero = arr((await req('support_zero', { tracks: p.tracks })).zero)
    }
  }
  if (p.buffs?.on && p.tracks.length && !res.cancelled) {
    const prep = await req('buff_auto_prepare', { tracks: p.tracks, keep: p.buffs.keep, keepIds: p.buffs.keepIds })
    const b: NonNullable<AutoResult['apoio']> = (res.apoio = { desligados: arr(prep.desligados), mantidos: prep.mantidos, passos: [], motivo: 'parou', grupos: [], spiritAntes: prep.spiritLivre, calculos: 0 })
    // cada grupo tem no máximo 1 skill + 5 suportes; o teto de passos só evita laço sem fim
    const teto = 6 * Math.max(1, (p.buffs.maxSkills ?? 8) + prep.mantidos)
    while (b.passos.length < teto) {
      if (parar()) { b.motivo = 'cancelado'; break }
      onProgress?.({ fase: 'skills de apoio', passos: b.passos.length, total: teto })
      const st = await req('buff_auto_step', { ...base, maxSkills: p.buffs.maxSkills, supportLevel: p.buffs.supportLevel ?? p.supports?.supportLevel })
      b.calculos += st.evals ?? 0
      if (st.done || !st.id || !st.tipo) { b.motivo = st.reason ?? 'parou'; res.metaFalta = !!st.metaFalta; break }
      b.passos.push({ tipo: st.tipo, id: st.id, name: st.name ?? st.id, level: st.level, grupo: st.grupo, persistente: st.persistente, modo: st.modo ?? 'nota', nota: st.nota, after: st.after ?? {}, dps: arr(st.dps) })
      res.metaFalta = !!st.metaFalta
    }
    if (b.passos.length >= teto) b.motivo = 'chegou ao limite de passos'
    const l = await req('buff_list', {})
    b.grupos = arr(l.grupos).map((g) => ({ ...g, supports: arr(g.supports) }))
    b.spiritLivre = l.spiritLivre
  }
  const uSlots = p.uniques?.slots ?? []
  if ((uSlots.length || p.uniques?.jewels) && !res.cancelled) {
    const modo = p.uniques?.modo ?? 'livre'
    const prep = await req('unique_auto_prepare', { slots: uSlots, jewels: p.uniques?.jewels, range: p.uniques?.range, keepUniques: p.uniques?.keep, modo, proibidos: p.uniques?.proibidos })
    const u: NonNullable<AutoResult['unicos']> = (res.unicos = { slots: arr(prep.slots), candidatos: prep.uniques, passos: [], motivo: 'sem parte para único', postos: [], calculos: 0, modo, proibidos: modo === 'proibidos' ? p.uniques?.proibidos?.length ?? 0 : undefined })
    // cada parte pode trocar de único mais de uma vez (o melhor muda quando outra parte muda), até 2 por parte
    while (u.slots.length && u.passos.length < u.slots.length * 2) {
      if (parar()) { u.motivo = 'cancelado'; break }
      onProgress?.({ fase: 'únicos', passos: u.passos.length, total: u.slots.length })
      const st = await req('unique_auto_step', { ...base, level: p.uniques?.level })
      u.calculos += st.evals ?? 0
      if (st.done || !st.slot || !st.name) { u.motivo = st.reason ?? 'parou'; res.metaFalta = !!st.metaFalta; break }
      u.passos.push({ slot: st.slot, name: st.name, baseName: st.baseName, lines: arr(st.lines), antes: st.antes, level: st.level, modo: st.modo ?? 'nota', nota: st.nota, prevista: st.prevista, after: st.after ?? {}, dps: arr(st.dps) })
      res.metaFalta = !!st.metaFalta
    }
    if (u.slots.length && u.passos.length >= u.slots.length * 2) u.motivo = 'chegou ao limite de trocas'
    u.postos = arr((await req('unique_list', {})).uniques)
    // E5b: com restrição, quanto ela custa (os únicos de fora medidos contra a build depois dos únicos; nada muda)
    if (modo !== 'livre' && p.uniques?.custo !== false && u.slots.length && !parar()) {
      onProgress?.({ fase: 'custo da restrição', passos: 0, total: 1 })
      const c = await req('unique_custo', { ...base, level: p.uniques?.level })
      u.custo = { medidos: c.medidos, total: c.total, melhores: arr(c.melhores) }
      u.calculos += c.medidos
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
