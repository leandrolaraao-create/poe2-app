// Roteiro rumo ao alvo (pedido do Leandro, 11-12/12/2026): a build de referência em ordem, etapa por etapa, com o que
// muda em cada uma. Os números vêm do PoB (motor da referência); o que o autor não salvou fica "sem dado".
export interface RoteiroNo { id: number; name: string; asc: boolean; attr?: boolean; nota?: number }
export interface RoteiroEtapa {
  id: number; title: string; points: number; ascPoints: number
  add: RoteiroNo[] | Record<string, never>; remove: { id: number; name: string; asc: boolean }[] | Record<string, never>
  stats: { dps?: number; life?: number; es?: number; hits?: number }
}
export interface RoteiroGema { grupo: number; rotulo?: string; name: string; id?: string; support: boolean; level?: number; tier?: number; libera?: number; pedeNivel?: number; daItem?: boolean; enabled: boolean }
export interface RoteiroItem { slot: string; name: string; base?: string; rarity?: string; nivel?: number }
export interface RoteiroRef {
  etapas: RoteiroEtapa[] | Record<string, never>; gemas: RoteiroGema[] | Record<string, never>; itens: RoteiroItem[] | Record<string, never>
  calculos: number; conjuntos: { itens: number; gemas: number }
}
const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])
/** Avisos honestos sobre o que a referência não diz (sem inventar quando o autor trocou de gema ou de item). */
export function avisosRoteiro(r: RoteiroRef): string[] {
  const out: string[] = []
  const et = arr(r.etapas)
  if (et.length > 1 && r.conjuntos.itens <= 1) out.push('O autor salvou um conjunto só de itens: os números de todas as etapas usam esse equipamento (o do fim). Quando trocar cada item: sem dado; o app mostra o nível que o jogo pede.')
  if (et.length > 1 && r.conjuntos.gemas <= 1) out.push('O autor salvou um conjunto só de gemas: as etapas iniciais são medidas com as gemas do fim. Com que skill ele sobe de nível: sem dado.')
  const asc = new Set(et.map((e) => e.ascPoints))
  if (et.length > 1 && asc.size === 1) out.push(`Todas as etapas têm ${[...asc][0]} pontos de ascensão: o autor não marcou quando fazer cada provação (sem dado).`)
  const zeros = et.reduce((n, e) => n + arr(e.add).filter((a) => !a.asc && (a.nota ?? 0) === 0).length, 0)
  const total = et.reduce((n, e) => n + arr(e.add).filter((a) => !a.asc).length, 0)
  if (total && zeros / total > 0.3) out.push(`${zeros} de ${total} nós não mudam a nota da habilidade X com o equipamento salvo (atributos, ou nós de outra arma ou skill que o autor usou antes).`)
  return out
}
