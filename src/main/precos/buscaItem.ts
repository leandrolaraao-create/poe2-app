// Fase 6b: do item lido no Ctrl+C para a busca do site oficial do trade.
import type { ParsedItem, ParsedLine } from '../item/ctrlc'
import type { ModDictionary } from '../item/modDictionary'
import { minimoBusca, type BuscaTrade, type FiltroTrade } from '@shared/tradeLink'

const GRUPOS: Record<ParsedLine['kind'], string[]> = {
  explicit: ['explicit'],
  implicit: ['implicit'],
  rune: ['rune'],
  corruption: ['enchant']
}

export interface BuscaDoItem {
  busca: BuscaTrade
  /** linhas do item que ficaram fora da busca (sem mod único no trade) */
  fora: string[]
  /** mods explícitos que ficaram fora: o preço achado é de itens com menos mods que este */
  explicitosFora: number
}

/**
 * Raro e mágico: mods explícitos ligados com mínimo = valor × fração; implícitos, runas e corrupção entram desligados.
 * `daBase`: ids (sem o grupo) dos mods que podem nascer na base, dos arquivos do jogo; separa mods de mesmo texto.
 * Único: busca pelo nome, todos os mods desligados (a pessoa liga no site o que quiser).
 */
export function buscaDoItem(item: ParsedItem, dict: ModDictionary, liga: string, fracao: number, daBase?: ReadonlySet<string>): BuscaDoItem | undefined {
  if (!item.lang || !liga) return undefined
  const base = item.basePt
  if (!base && !item.name) return undefined
  const local = item.shown.armour !== undefined || item.shown.evasion !== undefined || item.shown.energyShield !== undefined || item.shown.physMin !== undefined || item.shown.attackRate !== undefined
  const filtros: FiltroTrade[] = []
  const fora: string[] = []
  let explicitosFora = 0
  for (const l of item.lines) {
    if (/^(?:Grants Skill|Concede (?:a )?Habilidade):/.test(l.pt)) continue
    // criado, rompido e profanado têm grupo próprio no trade; com duas marcas o app não sabe em qual o site põe
    const grupos = l.tipoDesconhecido || (l.marcas?.length ?? 0) > 1 ? [] : l.marcas?.length ? l.marcas : GRUPOS[l.kind]
    const s = dict.tradeStat(l.pt, item.lang, grupos, local, daBase)
    if (!s) { fora.push(l.pt); if (l.kind === 'explicit') explicitosFora++; continue }
    if (filtros.some((f) => f.id === s.id)) { fora.push(l.pt); if (l.kind === 'explicit') explicitosFora++; continue }
    const desligado = item.rarity === 'UNIQUE' || l.kind !== 'explicit'
    filtros.push({ id: s.id, texto: l.pt, min: minimoBusca(s.valores, fracao), desligado })
  }
  return {
    busca: { lang: item.lang, liga, rarity: item.rarity, nome: item.rarity === 'UNIQUE' ? item.name : undefined, base, filtros },
    fora,
    explicitosFora: item.rarity === 'UNIQUE' ? 0 : explicitosFora
  }
}
