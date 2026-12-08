import type { StatKey, Stats } from '@shared/engine'
import type { BuildSource } from '@shared/ipc'

const nf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })

/** Número do PoB formatado; ausente = "sem dado" (regra nº 1). */
export function formatStat(stats: Stats, key: StatKey): string {
  const v = stats[key]
  return typeof v === 'number' ? nf.format(v) : 'sem dado'
}

export function formatSource(s: BuildSource): string {
  const when = new Date(s.importedAt).toLocaleString('pt-BR')
  if (s.kind === 'api-ggg') return `API oficial da GGG (${s.characterName}), ${when}`
  if (s.kind === 'arquivo-pob') return `arquivo do Path of Building (${s.file.split(/[\\/]/).pop()}), ${when}`
  return `código do Path of Building colado, ${when}`
}
