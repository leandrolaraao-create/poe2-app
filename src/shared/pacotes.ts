/** 0.1.91 (P3): pacote do grafo (quem produz um estado + quem consome), até 3 peças */
export interface PacoteGrafoPeca { tipo: 'no' | 'suporte' | 'gema' | 'unico'; slot?: string; raw?: string; sai?: string; id: number | string; nome: string; nivel?: number; custo?: number; motivo?: string; suportesDepois?: { id: string; level?: number }[] }
export interface PacoteGrafoMedida { dps?: number; defesa?: number; spiritLivre?: number; manaLivre?: number }
export interface PacoteGrafo {
  estado: string; var: string; rotulo: string; pecas: PacoteGrafoPeca[]; pontos: number; encaixes: number
  real: PacoteGrafoMedida; tudoLigado?: PacoteGrafoMedida; porCusto: number
  alternativas?: { tipo: string; id: number | string; nome: string; dps?: number }[] | Record<string, never>
}
export interface PacotesGrafoResult {
  skill?: string; pacotes: PacoteGrafo[] | Record<string, never>; cortados: { dano: number; defesa: number }
  minDano: number; minDefesa: number; medidas: number; limiteMedidas?: boolean; estadosOlhados: number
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
