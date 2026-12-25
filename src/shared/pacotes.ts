/** 0.1.91 (P3): pacote do grafo (quem produz um estado + quem consome), até 3 peças */
export interface PacoteGrafoPeca {
  tipo: 'no' | 'suporte' | 'gema' | 'unico'; slot?: string; raw?: string; sai?: string; id: number | string; nome: string; nivel?: number; custo?: number; motivo?: string; suportesDepois?: { id: string; level?: number }[]
  /** 0.1.109: gema que vira grupo novo com os suportes dela (a peça "suporte" com noGrupoNovo já vai junto aqui) */
  gemas?: { id: string; level?: number; quality?: number }[]
  /** 0.1.109: suporte que vai no grupo novo da peça "gema" do mesmo cartão (não na skill X) */
  noGrupoNovo?: boolean
}
/** dps e defesa: variação em % contra a build de agora; dpsSeg e golpes: o número medido (dano por segundo da skill e golpes aguentados) */
export interface PacoteGrafoMedida { dps?: number; defesa?: number; dpsSeg?: number; golpes?: number; /** pontos de atributo que faltam com as peças (soma de Força, Destreza e Inteligência) */ faltaAtributo?: number; spiritLivre?: number; manaLivre?: number }
export interface PacoteGrafo {
  estado: string; var: string; rotulo: string; pecas: PacoteGrafoPeca[]; pontos: number; encaixes: number
  real: PacoteGrafoMedida; tudoLigado?: PacoteGrafoMedida; porCusto: number
  alternativas?: { tipo: string; id: number | string; nome: string; dps?: number }[] | Record<string, never>
}
export interface PacotesGrafoResult {
  skill?: string; pacotes: PacoteGrafo[] | Record<string, never>; cortados: { dano: number; defesa: number; /** as peças deixariam o spirit negativo ou a mana menor que o custo */ recurso?: number }
  /** pontos da árvore que a build ainda tem pelo nível */
  pontosLivres?: number
  minDano: number; minDefesa: number; medidas: number; limiteMedidas?: boolean; estadosOlhados: number
}
/** "3 caminhos": os 3 melhores de estados diferentes, pelo ganho por custo. Só os que melhoram a build de agora (dano ou
 *  defesa sobe e nenhum dos dois cai mais de 10%); real.dps e real.defesa já são a variação em %, medida pelo motor. */
export function tresCaminhos(res: PacotesGrafoResult | undefined): PacoteGrafo[] {
  const l = (Array.isArray(res?.pacotes) ? [...res.pacotes] : []).filter((p) => {
    const d = p.real.dps, f = p.real.defesa
    if (d === undefined && f === undefined) return false
    return (d ?? 0) > -10 && (f ?? 0) > -10 && ((d ?? 0) > 0.5 || (f ?? 0) > 0.5)
  })
  // primeiro o que cabe nos pontos que o nível dá
  const cabe = (p: PacoteGrafo) => res?.pontosLivres === undefined || p.pontos <= res.pontosLivres
  l.sort((a, b) => Number(cabe(b)) - Number(cabe(a)) || b.porCusto - a.porCusto)
  const vistos = new Set<string>()
  const out: PacoteGrafo[] = []
  for (const p of l) { if (vistos.has(p.estado)) continue; vistos.add(p.estado); out.push(p); if (out.length === 3) break }
  return out
}
// E5a (plano de evolução; desenho em planejamento-evolucao/e4-desenho-criador.md): detector de pacotes, só leitura.
// O motor lê os papéis das etiquetas que o PoB pôs em cada efeito: escalonador (cresce com um recurso, ex. Archmage
// "por 100 de mana") e conversor ("<A>ConvertTo<B>", ex. Eldritch Battery: escudo vira mana). Cada peça e cada
// pacote (escalonador + conversor que chega no recurso dele) é medido no PoB, sozinho e junto.
export interface PacotePeca {
  tipo: 'no' | 'gema'
  id: number | string
  nome: string
  /** nó: pontos do caminho */
  custo?: number
  nivel?: number
  /** gema: atributo que falta para usar (buraco que árvore e itens tapam) */
  faltaAtributo?: Partial<Record<'str' | 'dex' | 'int', number>>
}
export interface PacoteMedida { dps?: number; defesa?: number; spiritLivre?: number; manaLivre?: number; erro?: string }
export interface PacotePapel { peca: PacotePeca; recurso?: string; de?: string; para?: string; mod: string; sozinho: PacoteMedida }
export interface Pacote { recurso: string; escalonador: PacotePeca; conversor: PacotePeca; junto: PacoteMedida; sinergia?: number }
export interface PacotesResult {
  skill?: string
  escalonadores: PacotePapel[] | Record<string, never>
  conversores: PacotePapel[] | Record<string, never>
  pacotes: Pacote[] | Record<string, never>
}
const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])

/** o que o pacote abre de buraco, para a tela: spirit negativo, defesa que cai, atributo que falta */
export function buracos(p: Pacote): string[] {
  const b: string[] = []
  if (typeof p.junto.spiritLivre === 'number' && p.junto.spiritLivre < 0) b.push(`spirit fica em ${Math.round(p.junto.spiritLivre)}`)
  if (typeof p.junto.defesa === 'number' && p.junto.defesa < -1) b.push(`defesa cai ${Math.abs(p.junto.defesa).toFixed(0)}%`)
  for (const x of [p.escalonador, p.conversor]) {
    const f = x.faltaAtributo
    if (f) for (const [k, v] of Object.entries(f)) if (v) b.push(`${x.nome}: faltam ${v} de ${k === 'str' ? 'Força' : k === 'dex' ? 'Destreza' : 'Inteligência'}`)
  }
  return b
}
/** pacote que rende mais junto do que as duas peças sozinhas (mesma régua da sinergia de par, fase 15e) */
export const ehSinergia = (p: Pacote): boolean => typeof p.sinergia === 'number' && p.sinergia > 1.05
export const listaPacotes = (r: PacotesResult): Pacote[] => arr(r.pacotes)
export const listaPapeis = (v: PacotePapel[] | Record<string, never>): PacotePapel[] => arr(v)

/** 0.1.109: junta os cartões do empalamento (pacotes_empalamento) aos do grafo, na mesma ordem por ganho por custo */
export function juntarPacotesGrafo(r: PacotesGrafoResult, imp: PacotesGrafoResult): PacotesGrafoResult {
  const extra = Array.isArray(imp.pacotes) ? imp.pacotes : []
  if (!extra.length) return r
  const lista = [...(Array.isArray(r.pacotes) ? r.pacotes : []), ...extra]
  lista.sort((a, b) => b.porCusto - a.porCusto || (b.real.dps ?? 0) - (a.real.dps ?? 0))
  r.pacotes = lista
  r.medidas += imp.medidas
  r.estadosOlhados += imp.estadosOlhados
  r.cortados = { dano: r.cortados.dano + imp.cortados.dano, defesa: r.cortados.defesa + imp.cortados.defesa }
  return r
}
/** 0.1.109: as gemas do grupo novo de uma peça "gema" (ela e os suportes do cartão que vão com ela) */
export const gemasDaPeca = (x: PacoteGrafoPeca): { id: string; level: number; quality: number }[] =>
  (x.gemas ?? [{ id: x.id as string, level: x.nivel ?? 1 }]).map((g) => ({ id: g.id, level: g.level ?? 1, quality: g.quality ?? 0 }))
