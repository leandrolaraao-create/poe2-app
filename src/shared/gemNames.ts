// Nome das gemas como aparece no cliente pt-BR do jogo. O PoB só tem os nomes em inglês.
// Fonte: listas oficiais do trade do jogo (en e pt-BR), pareadas por scripts/gem-names-ptbr.py.
// Sem par confiável = continua em inglês, marcado com "(en)" (regra nº 1: sem tradução inventada).
import data from './data/gem-names-ptbr.json'

const NAMES: Record<string, string> = data.nomes
/** marca de nome sem tradução oficial */
export const UNTRANSLATED = ' (en)'

/** "Contagion" -> "Contágio"; nome desconhecido -> "Freezing Shards (en)"; vazio fica vazio */
export function gemPt(name: string | undefined): string | undefined {
  if (!name) return name
  const n = name.trim()
  return NAMES[n] ?? (n.endsWith(UNTRANSLATED) ? n : n + UNTRANSLATED)
}

/** igual a gemPt, mas devolve undefined quando não há tradução (para quem quer decidir o que fazer) */
export function gemPtOrUndefined(name: string): string | undefined {
  return NAMES[name.trim()]
}
