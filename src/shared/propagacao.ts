// Tela "Dano, área e propagação" (simplificação para leigos, 24/12): os números da habilidade que o PoB já calcula
// (dano por segundo, raio da área, projéteis, encadear, perfurar, bifurcar) e as trocas de suporte medidas nas três.
// Regra nº 1: nenhum número inventado. "Acertos por uso" é um TETO feito só com números do PoB (projéteis × (1 +
// encadeamentos)): o máximo se houver inimigos para todos os saltos. Quantos inimigos há na tela é sem dado.

/** números de uma habilidade como o PoB devolve (undefined = o PoB não tem esse número para ela) */
export interface Dap {
  dps?: number
  /** raio da área em metros (só habilidade com área) */
  area?: number
  /** projéteis por uso (só habilidade de projétil) */
  projeteis?: number
  encadeia?: number
  perfura?: number
  bifurca?: number
  divide?: number
  custo?: number
  temArea: boolean
  temProjetil: boolean
}

export interface DapTrava { needLevel?: number; needSupportGem?: number; missing?: { str?: number; dex?: number; int?: number } }

export interface DapCand {
  id: string
  nome: string
  nivel?: number
  /** texto do jogo (em inglês, como os outros termos do jogo) */
  descricao?: string
  /** quantas linhas do efeito o PoB não calcula (efeito fora da conta) */
  semMapa: number
  /** nomes internos das linhas que o PoB não calcula (dica ao passar o mouse) */
  semMapaStats?: string[]
  familias: string[]
  /** por = entra no encaixe livre; troca = no lugar do suporte `sai` */
  modo: 'por' | 'troca'
  sai?: { id: string; nome: string }
  trava?: DapTrava
  /** números depois da troca; quebra = o PoB desliga a habilidade */
  depois?: Dap
  quebra?: string
}

export interface DapAtual { id: string; nome: string; nivel?: number; semMapa: number; semMapaStats?: string[]; descricao?: string; /** números sem ele */ sem?: Dap; quebra?: string }

export interface DapResult {
  skill?: string
  group: number
  deItem: boolean
  slots: number
  base: Dap
  atuais: DapAtual[]
  cands: DapCand[]
  parcial?: boolean
  erro?: string
}

const ok = (v?: number): v is number => typeof v === 'number' && Number.isFinite(v)

/** teto de acertos por uso: projéteis × (1 + encadeamentos). Só com números do PoB; sem projétil nem encadear = sem dado */
export function teto(d: Dap): number | undefined {
  const enc = ok(d.encadeia) ? Math.max(0, d.encadeia) : 0
  if (d.temProjetil && ok(d.projeteis)) return Math.round(d.projeteis * (1 + enc) * 100) / 100
  if (enc > 0) return Math.round((1 + enc) * 100) / 100
  return undefined
}

/** área coberta (m²) a partir do raio do PoB: π r² (geometria, não estimativa) */
export function areaM2(d: Dap): number | undefined {
  return d.temArea && ok(d.area) && d.area > 0 ? Math.PI * d.area * d.area : undefined
}

export function pct(antes?: number, depois?: number): number | undefined {
  if (!ok(antes) || !ok(depois) || antes <= 0) return undefined
  return ((depois - antes) / antes) * 100
}

/** quanto muda a parte "limpar mapa": média do que existe entre área (m²) e teto de acertos */
export function pctLimpar(antes: Dap, depois: Dap): number | undefined {
  const partes = [pct(areaM2(antes), areaM2(depois)), pct(teto(antes), teto(depois))].filter(ok)
  if (!partes.length) return undefined
  return partes.reduce((a, b) => a + b, 0) / partes.length
}

/**
 * nota da troca no peso escolhido (pesoDano 0..1; o resto vai para limpar mapa). Sem número de limpar (habilidade
 * sem área nem projétil), vale só o dano. Sem número de dano, só limpar. Nenhum dos dois: undefined.
 */
export function notaDap(antes: Dap, depois: Dap, pesoDano: number): number | undefined {
  const w = Math.min(1, Math.max(0, pesoDano))
  const d = pct(antes.dps, depois.dps)
  const l = pctLimpar(antes, depois)
  if (ok(d) && ok(l)) return w * d + (1 - w) * l
  if (ok(d)) return d
  if (ok(l)) return l
  return undefined
}

/** efeitos que se multiplicam: mais de 1 projétil e encadear. Texto da conta para a tela. */
export function multiplicacao(d: Dap): { projeteis: number; encadeia: number; total: number } | undefined {
  if (!d.temProjetil || !ok(d.projeteis) || !ok(d.encadeia) || d.projeteis <= 1 || d.encadeia <= 0) return undefined
  return { projeteis: d.projeteis, encadeia: d.encadeia, total: teto(d)! }
}

/** candidatos ordenados pela nota no peso escolhido (travados e os que quebram vão para o fim) */
export function ordenar(r: DapResult, pesoDano: number): (DapCand & { nota?: number })[] {
  const lista = r.cands.map((c) => ({ ...c, nota: c.depois && !c.quebra ? notaDap(r.base, c.depois, pesoDano) : undefined }))
  const grupo = (c: { trava?: DapTrava; quebra?: string; nota?: number }) => (c.quebra || c.nota === undefined ? 2 : c.trava ? 1 : 0)
  return lista.sort((a, b) => grupo(a) - grupo(b) || (b.nota ?? -Infinity) - (a.nota ?? -Infinity) || a.nome.localeCompare(b.nome))
}
