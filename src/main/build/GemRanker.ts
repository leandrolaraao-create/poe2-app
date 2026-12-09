// Ranking de gemas pelo nível do personagem: quais skills e suportes dão mais dano no nível atual.
// Tudo é calculado pelo PoB num motor SEPARADO (o Ctrl+C não espera). O app não sabe quais gemas a pessoa tem:
// mostra o possível no nível dela. Cenário declarado: gema no maior nível que o personagem usa, qualidade 0;
// só gemas comuns (tier 1+): linhagem e skills de item ficam de fora.
//   Rápido: um suporte de cada vez (o melhor de cada passo). Segundos; pode não achar o máximo absoluto.
//   Completo: todas as combinações entre os melhores suportes de cada skill (os que mais ajudam sozinhos).
import type { ComboResult, EngineCommands, GemCatalog, GemInfo } from '@shared/engine'
import type { GemPair, GemRankMode, GemRankProgress, GemRankResult, GemRankRow } from '@shared/gemRank'

type Req = <K extends keyof EngineCommands>(cmd: K, params: EngineCommands[K]['params']) => Promise<EngineCommands[K]['result']>

const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])
/** "Pierce III" -> "Pierce": tiers da mesma gema não vão juntos */
export const family = (name: string) => name.replace(/\s+(I|II|III|IV|V)$/, '')

export interface GemRankOptions {
  mode: GemRankMode
  /** quantos suportes por skill */
  slots: number
  /** tier máximo dos suportes (nível da gema de suporte bruta); ausente = pelo nível do personagem */
  supportLevel?: number
  /** quantas skills testar (as de maior DPS sozinhas, mais as que já estão na build) */
  topSkills?: number
  /** modo completo: quantos suportes (os melhores sozinhos) entram nas combinações; padrão = poolFor(slots) */
  poolSize?: number
  /** skills que estão na build hoje, com o DPS atual */
  current?: { name: string; dps?: number }[]
  /** testar pares de skills (skill + parceira na build, com as caixas da Configuração do PoB) */
  pairs?: boolean
  /** quantas parceiras mostrar por skill */
  maxPairs?: number
  onProgress?(p: GemRankProgress): void
  cancelled?(): boolean
}

export function choose(n: number, k: number): number {
  let r = 1
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1)
  return Math.round(r)
}
/** modo completo: o maior grupo de suportes (até 20) com no máximo ~3000 combinações por skill */
export function poolFor(slots: number): number {
  let n = slots
  while (n < 20 && choose(n + 1, slots) <= 3000) n++
  return n
}

/** todas as combinações de k itens de uma lista */
export function combinations<T>(list: T[], k: number): T[][] {
  const out: T[][] = []
  const pick = (start: number, acc: T[]) => {
    if (acc.length === k) { out.push(acc.slice()); return }
    for (let i = start; i <= list.length - (k - acc.length); i++) { acc.push(list[i]!); pick(i + 1, acc); acc.pop() }
  }
  if (k <= list.length && k >= 0) pick(0, [])
  return out
}

function missingText(g: GemInfo, level?: number): string {
  const parts: string[] = []
  if (g.level === undefined && g.needLevel !== undefined) parts.push(`Nv ${g.needLevel}${level !== undefined ? ` (faltam ${g.needLevel - level})` : ''}`)
  if (g.needSupportGem !== undefined) parts.push(`gema de suporte bruta nv ${g.needSupportGem}`)
  if (g.missing?.str) parts.push(`+${g.missing.str} For`)
  if (g.missing?.dex) parts.push(`+${g.missing.dex} Des`)
  if (g.missing?.int) parts.push(`+${g.missing.int} Int`)
  return parts.join(' · ')
}

function breaksOf(r: ComboResult, cat: GemCatalog): string[] {
  const out: string[] = []
  if (r.disableReason) out.push(`habilidade desligada (${r.disableReason})`)
  if (typeof r.manaCost === 'number' && typeof r.manaFree === 'number' && r.manaCost > r.manaFree) out.push(`mana livre (${Math.round(r.manaFree)}) não cobre o custo (${Math.round(r.manaCost)})`)
  if (typeof r.spiritFree === 'number' && r.spiritFree < 0 && (cat.spiritFree ?? 0) >= 0) out.push(`spirit insuficiente (${Math.round(r.spiritFree)})`)
  return out
}

export async function rankGems(req: Req, opt: GemRankOptions): Promise<GemRankResult> {
  const t0 = Date.now()
  const cat = await req('gem_catalog', opt.supportLevel ? { supportLevel: opt.supportLevel } : {})
  const real = (g: GemInfo) => (g.tier ?? 0) >= 1
  const actives = arr<GemInfo>(cat.actives).filter(real)
  // suportes: os que o personagem pode usar, só o tier mais alto de cada família
  const bestTier = new Map<string, GemInfo>()
  for (const g of arr<GemInfo>(cat.supports).filter((g) => real(g) && g.usable)) {
    const f = family(g.name)
    const cur = bestTier.get(f)
    if (!cur || (g.tier ?? 0) > (cur.tier ?? 0)) bestTier.set(f, g)
  }
  const supports = [...bestTier.values()]
  const supById = new Map(supports.map((g) => [g.id, g]))
  const cancelled = () => opt.cancelled?.() ?? false
  let doneCalcs = 0
  const tCalc = Date.now()
  const progress = (phase: string, done: number, total: number, calcsLeft: number) => {
    const per = doneCalcs > 0 ? (Date.now() - tCalc) / doneCalcs : undefined
    opt.onProgress?.({ phase, done, total, etaSec: per !== undefined ? Math.round((per * calcsLeft) / 1000) : undefined })
  }

  // 1) DPS de cada skill sozinha (as que pode usar e as que ainda não)
  progress('testando cada habilidade sozinha', 0, 1, actives.length)
  const base = arr<ComboResult>(await req('gem_actives', { ids: actives.map((g) => g.id) }))
  doneCalcs += actives.length
  const baseById = new Map(base.map((r) => [r.id!, r]))
  const dmg = (g: GemInfo) => baseById.get(g.id)?.dps ?? 0
  const currentNames = new Set((opt.current ?? []).map((c) => c.name))
  const top = opt.topSkills ?? 10
  const usable = actives.filter((g) => g.usable && dmg(g) > 0).sort((a, b) => dmg(b) - dmg(a))
  const chosen = [...usable.slice(0, top), ...usable.slice(top).filter((g) => currentNames.has(g.name))]
  // futuro: só as que entrariam na lista de hoje (sozinhas dão mais que a última das escolhidas)
  const floor = usable.length ? dmg(usable[Math.min(top, usable.length) - 1]!) : 0
  const future = actives.filter((g) => !g.usable && dmg(g) > floor).sort((a, b) => dmg(b) - dmg(a)).slice(0, 5)
  const all = [...chosen.map((g) => ({ g, fut: false })), ...future.map((g) => ({ g, fut: true }))]

  const rows: { row: GemRankRow; fut: boolean; id: string; supIds: string[] }[] = []
  const pool = opt.poolSize ?? poolFor(opt.slots)
  // estimativa de contas para o tempo que falta
  const perSkill = opt.mode === 'rapido' ? supports.length * opt.slots : supports.length + choose(Math.min(pool, supports.length), Math.min(opt.slots, pool))
  let left = all.length * perSkill
  for (let i = 0; i < all.length && !cancelled(); i++) {
    const { g, fut } = all[i]!
    progress(`${g.name} (${i + 1} de ${all.length})`, i, all.length, left)
    const s = await req('gem_singles', { active: g.id, candidates: supports.map((x) => x.id) })
    const singles = arr<ComboResult>(s.singles).filter((r) => typeof r.dps === 'number')
    doneCalcs += supports.length; left -= supports.length
    const baseDps = s.base.dps
    let best: { ids: string[]; r: ComboResult } = { ids: [], r: s.base }
    if (opt.mode === 'rapido') {
      // um suporte de cada vez: a cada passo, o que mais aumenta o DPS
      const sorted = singles.slice().sort((a, b) => b.dps! - a.dps!)
      if (sorted[0] && sorted[0].dps! > (baseDps ?? 0)) best = { ids: [sorted[0].id!], r: sorted[0] }
      const compat = singles.map((r) => r.id!)
      for (let step = 2; step <= opt.slots && best.ids.length === step - 1 && !cancelled(); step++) {
        const fams = new Set(best.ids.map((id) => family(supById.get(id)!.name)))
        const cand = compat.filter((id) => !best.ids.includes(id) && !fams.has(family(supById.get(id)!.name)))
        const res = arr<ComboResult>(await req('gem_combos', { active: g.id, combos: cand.map((id) => [...best.ids, id]) }))
        doneCalcs += cand.length; left -= cand.length
        let k = -1
        res.forEach((r, j) => { if (typeof r.dps === 'number' && r.dps > (best.r.dps ?? 0) && (k < 0 || r.dps > res[k]!.dps!)) k = j })
        if (k >= 0) best = { ids: [...best.ids, cand[k]!], r: res[k]! }
      }
    } else {
      // todas as combinações entre os melhores suportes sozinhos (só os que ajudam)
      const helpful = singles.filter((r) => r.dps! > (baseDps ?? 0)).sort((a, b) => b.dps! - a.dps!).map((r) => r.id!)
      const picked: string[] = []
      for (const id of helpful) {
        if (picked.length >= pool) break
        if (!picked.some((p) => family(supById.get(p)!.name) === family(supById.get(id)!.name))) picked.push(id)
      }
      const k = Math.min(opt.slots, picked.length)
      const combos = combinations(picked, k)
      for (let c = 0; c < combos.length && !cancelled(); c += 40) {
        const batch = combos.slice(c, c + 40)
        const res = arr<ComboResult>(await req('gem_combos', { active: g.id, combos: batch }))
        doneCalcs += batch.length; left -= batch.length
        res.forEach((r, j) => { if (typeof r.dps === 'number' && r.dps > (best.r.dps ?? 0)) best = { ids: batch[j]!, r } })
        progress(`${g.name} (${i + 1} de ${all.length}): ${Math.min(c + 40, combos.length)} de ${combos.length} combinações`, i, all.length, left)
      }
    }
    rows.push({
      fut, id: g.id, supIds: best.ids,
      row: {
        name: g.name, level: g.level, baseDps, supports: best.ids.map((id) => supById.get(id)?.name ?? id), dps: best.r.dps, manaCost: best.r.manaCost, speed: best.r.speed, manaFree: best.r.manaFree, manaRegen: best.r.manaRegen,
        currentDps: opt.current?.find((c) => c.name === g.name)?.dps, missing: fut ? missingText(g, cat.level) : undefined, breaks: breaksOf(best.r, cat)
      }
    })
  }
  // Pares de skills: cada skill que pode usar (com a melhor combinação de suportes) e cada outra skill que o
  // personagem pode usar na build junto, com as caixas da Configuração do PoB dela ligadas. Só fica o que o PoB
  // diz que aumenta o DPS (mais de 1%).
  let pairsTested = 0
  if (opt.pairs && !cancelled()) {
    const partners = actives.filter((g) => g.usable)
    const todo = rows.filter((r) => !r.fut && typeof r.row.dps === 'number' && r.row.dps > 0)
    let leftPairs = todo.length * partners.length
    for (let i = 0; i < todo.length && !cancelled(); i++) {
      const r = todo[i]!
      const list = partners.filter((p) => p.id !== r.id).map((p) => p.id)
      const found: GemPair[] = []
      let baseDps: number | undefined
      for (let c = 0; c < list.length && !cancelled(); c += 60) {
        progress(`pares de habilidades: ${r.row.name} (${i + 1} de ${todo.length})`, i, todo.length, leftPairs)
        const batch = list.slice(c, c + 60)
        const res = await req('gem_pairs', { active: r.id, supports: r.supIds, partners: batch })
        doneCalcs += batch.length + 1; leftPairs -= batch.length; pairsTested += batch.length
        baseDps = res.base.dps
        for (const x of arr<ComboResult>(res.pairs)) {
          if (typeof x.dps !== 'number' || !baseDps || x.dps <= baseDps * 1.01) continue
          const pg = actives.find((a) => a.id === x.id)!
          const br = breaksOf(x, cat)
          // a parceira sozinha: se o PoB a desliga (ex.: pede arma que você não usa), o ganho não vale e ela sai
          const pb = baseById.get(pg.id)
          if (pb?.disableReason) continue
          found.push({ partner: pg.name, level: pg.level, dps: x.dps, pct: ((x.dps - baseDps) / baseDps) * 100, checks: x.checks ?? [],
            partnerManaCost: baseById.get(pg.id)?.manaCost, partnerSpeed: baseById.get(pg.id)?.speed, manaFree: x.manaFree, manaRegen: x.manaRegen, spiritFree: x.spiritFree, breaks: br })
        }
      }
      found.sort((a, b) => (a.breaks.length - b.breaks.length) || (b.dps ?? 0) - (a.dps ?? 0))
      r.row.pairs = found.slice(0, opt.maxPairs ?? 3)
    }
  }
  const byDps = (a: GemRankRow, b: GemRankRow) => (a.breaks.length - b.breaks.length) || (b.dps ?? 0) - (a.dps ?? 0)
  return {
    mode: opt.mode, slots: opt.slots, level: cat.level, skillGemLevel: cat.skillGemLevel, supportLevel: cat.supportLevel, autoSupportLevel: cat.autoSupportLevel, supportsTested: supports.length, pairsTested: opt.pairs ? pairsTested : undefined, pool: opt.mode === 'completo' ? pool : undefined, cancelled: cancelled(), seconds: (Date.now() - t0) / 1000,
    usable: rows.filter((r) => !r.fut).map((r) => r.row).sort(byDps),
    future: rows.filter((r) => r.fut).map((r) => r.row).sort(byDps)
  }
}
