// Fase 15c: build de referência lado a lado com a build do app. Os números vêm do PoB (um motor para cada build);
// aqui só se monta a tabela e as metas para a árvore automática.
import type { RefProfile, TreeMetas } from './montar'

export type RefKind = 'mais' | 'menos' | 'info'
export interface RefRow {
  key: string
  label: string
  ref?: number
  mine?: number
  /** 'mais' = maior é melhor; 'info' = só mostra */
  kind: RefKind
  unit?: string
  /** a build do app alcança ou passa a referência; ausente = sem dado ou só informação */
  ok?: boolean
}

const RES = [['Fire', 'fogo'], ['Cold', 'frio'], ['Lightning', 'raio'], ['Chaos', 'caos']] as const
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])

/** dano por segundo de cada habilidade pelo nome (o maior, se ela aparece em mais de um grupo) */
export function danoPorSkill(p: RefProfile): Map<string, number> {
  const m = new Map<string, number>()
  for (const g of arr(p.skills?.groups)) {
    if (!g.enabled) continue
    for (const a of arr(g.actives)) {
      const v = num(a.CombinedDPS)
      if (a.name && v !== undefined && v > (m.get(a.name) ?? -1)) m.set(a.name, v)
    }
  }
  return m
}

export function refRows(ref: RefProfile, mine: RefProfile, maxSkills = 6): RefRow[] {
  const r = ref.summary.stats as Record<string, number | undefined>, m = mine.summary.stats as Record<string, number | undefined>
  const rows: RefRow[] = [{ key: 'level', label: 'Nível', ref: ref.summary.level, mine: mine.summary.level, kind: 'info' }]
  const mais = (key: string, label: string, unit?: string) => rows.push({ key, label, ref: num(r[key]), mine: num(m[key]), kind: 'mais', unit })
  mais('Life', 'Vida'); mais('Mana', 'Mana'); mais('EnergyShield', 'Escudo de energia')
  for (const [k, pt] of RES) mais(`${k}Resist`, `Resistência a ${pt}`, '%')
  mais('TotalNumberOfHits', 'Golpes do alvo aguentados')
  const dr = danoPorSkill(ref), dm = danoPorSkill(mine)
  const nomes = [...new Set([...dr.keys(), ...dm.keys()])].sort((a, b) => (dr.get(b) ?? -1) - (dr.get(a) ?? -1) || (dm.get(b) ?? -1) - (dm.get(a) ?? -1)).slice(0, maxSkills)
  for (const n of nomes) rows.push({ key: `dps:${n}`, label: n, ref: dr.get(n), mine: dm.get(n), kind: 'mais' })
  for (const row of rows) if (row.kind === 'mais' && row.ref !== undefined && row.mine !== undefined) row.ok = row.mine >= row.ref
  return rows
}

/**
 * Metas da árvore automática a partir da referência: vida, mana e escudo dela; resistência no limite onde ela está no
 * limite (o PoB diz quanto falta); dano mínimo só se a habilidade X da build do app existe na referência (outra
 * habilidade não serve de comparação).
 */
/** valores iniciais das metas sobre a referência (a pessoa muda): 100% do dano e 100% do tempo de sobrevivência (Leandro
 * 24/12, "por padrão 100% de cada"; antes 80%/90%, E4/E5b). No banco de provas o app passa o criador nos dois. */
export const PCT_REF_PADRAO = { dps: 100, tempo: 100 }
export function metasDaRef(ref: RefProfile, skillX?: string, pct: { dps?: number; tempo?: number } = PCT_REF_PADRAO): { metas: TreeMetas; semDano?: string } {
  const r = ref.summary.stats as Record<string, number | undefined>
  const pos = (v?: number) => (v !== undefined && v > 0 ? Math.round(v) : undefined)
  const metas: TreeMetas = {
    life: pos(num(r.Life)), mana: pos(num(r.Mana)), es: pos(num(r.EnergyShield)),
    res: RES.map(([k]) => k).filter((k) => ref.missingResist?.[k] === 0)
  }
  // 0 ou vazio = meta desligada
  const fr = (p?: number) => (p !== undefined && p > 0 ? p / 100 : 0)
  const t = num(r.EHPSurvivalTime)
  // arredonda para baixo: com 100% a própria referência cumpre a meta (arredondar para cima a deixava faltando)
  if (t !== undefined && t > 0 && fr(pct.tempo) > 0) metas.tempo = Math.floor(t * fr(pct.tempo) * 100 + 1e-9) / 100
  const d = skillX ? danoPorSkill(ref).get(skillX) : undefined
  if (d !== undefined && d > 0 && fr(pct.dps) > 0) metas.dps = Math.floor(d * fr(pct.dps) + 1e-9)
  return { metas, semDano: skillX && d === undefined ? skillX : undefined }
}
