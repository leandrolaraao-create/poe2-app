import type { StatKey, Stats } from '@shared/engine'
import type { BuildSource } from '@shared/ipc'

import { gameNum } from '@shared/numFormat'

/** Número do PoB formatado; ausente = "sem dado" (regra nº 1). */
export function formatStat(stats: Stats, key: StatKey): string {
  const v = stats[key]
  return gameNum(v)
}

export function formatSource(s: BuildSource): string {
  const when = new Date(s.importedAt).toLocaleString('pt-BR')
  if (s.kind === 'api-ggg') return `API oficial da GGG (${s.characterName}), ${when}`
  if (s.kind === 'montada') return `montada no app (${s.base}), ${when}`
  if (s.kind === 'arquivo-build') return `arquivo .build do guia (${s.file.split(/[\\/]/).pop()}) no nível ${s.level}, ${when}`
  if (s.kind === 'arquivo-pob') return `arquivo do Path of Building (${s.file.split(/[\\/]/).pop()}), ${when}`
  return `código do Path of Building colado, ${when}`
}
