// Fase 18a: preço unitário em cima de cada casa das abas especiais do baú, sem ler a tela.
// Posição das casas: tabelas *StashTabLayout do próprio jogo (data/bau/layout.json, gerado por scripts/bau-layout.py).
// Onde o baú está na tela o jogo não diz em arquivo nenhum: a pessoa ajusta uma vez, apontando o mouse para o meio de
// duas casas (o app lê só a posição do mouse, no aperto da tecla dela). Preço: câmbio oficial (cambio.ts), pelo código do item.
import { type CambioTabela, type PrecoCambio, type RefMoeda } from './cambio'

export interface BauCasa {
  id: string
  en: string
  pt: string | null
  /** canto e tamanho na unidade das tabelas do jogo (casa comum = 78) */
  x: number; y: number; l: number; a: number
  sub?: string
  /** o jogo só mostra esta casa quando há item nela */
  some?: true
}
export interface BauAba { id: string; en: string; pt: string; casas: BauCasa[]; subs?: { id: string; en: string; pt: string }[] }
export interface BauLayout { fonte: string; patch: string; abas: BauAba[] }

/** ponto da tela = origem + ponto da tabela × escala; vale só para o tamanho de janela em que foi medido */
export interface BauAjuste { ox: number; oy: number; k: number; larg: number; alt: number }

export interface Ponto { x: number; y: number }

export interface BauCasaTela { x: number; y: number; l: number; a: number; nome: string; texto: string; moeda?: RefMoeda; some?: true }

export interface BauPayload {
  visivel: boolean
  abas: { id: string; nome: string }[]
  aba: string
  subs: { id: string; nome: string }[]
  sub?: string
  casas: BauCasaTela[]
  /** passo do ajuste: em qual casa parar o mouse */
  ajuste?: { passo: 1 | 2; casa: string; tecla: string; onde: string }
  aviso?: string
  rodape: string
}

export const casasDa = (aba: BauAba, sub?: string): BauCasa[] => (aba.subs ? aba.casas.filter((c) => c.sub === sub) : aba.casas)
export const meio = (c: BauCasa): Ponto => ({ x: c.x + c.l / 2, y: c.y + c.a / 2 })

/** As duas casas do ajuste: sempre visíveis, e o mais longe possível uma da outra nos dois sentidos. */
export function casasDoAjuste(casas: BauCasa[]): [BauCasa, BauCasa] | undefined {
  const fixas = casas.filter((c) => !c.some)
  let melhor: [BauCasa, BauCasa] | undefined
  let nota = 0
  for (let i = 0; i < fixas.length; i++) for (let j = i + 1; j < fixas.length; j++) {
    const a = meio(fixas[i]!), b = meio(fixas[j]!)
    const d = Math.min(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
    if (d > nota) { nota = d; melhor = a.y <= b.y ? [fixas[i]!, fixas[j]!] : [fixas[j]!, fixas[i]!] }
  }
  return melhor
}

/** Erro de mão aceito entre os dois pontos, em fração da altura da janela (13 px em 1080p: menos de um quarto de casa). */
const FOLGA = 0.012

export function calcularAjuste(ca: BauCasa, pa: Ponto, cb: BauCasa, pb: Ponto, janela: { larg: number; alt: number }): BauAjuste | { erro: string } {
  const a = meio(ca), b = meio(cb)
  const kx = (pb.x - pa.x) / (b.x - a.x), ky = (pb.y - pa.y) / (b.y - a.y)
  const k = (kx + ky) / 2
  // o jogo usa uma escala só: com os pontos certos, a distância medida bate com a da tabela nos dois sentidos
  const erro = Math.max(Math.abs(pb.x - pa.x - k * (b.x - a.x)), Math.abs(pb.y - pa.y - k * (b.y - a.y)))
  if (!(kx > 0 && ky > 0) || erro > FOLGA * janela.alt) return { erro: 'os dois pontos não batem com a aba escolhida: confira a aba e aponte de novo para o meio das duas casas' }
  // origem pela média dos dois pontos: divide o erro da mão entre eles
  return { k, ox: (pa.x + pb.x) / 2 - ((a.x + b.x) / 2) * k, oy: (pa.y + pb.y) / 2 - ((a.y + b.y) / 2) * k, ...janela }
}

export const ajusteServe = (a: BauAjuste | undefined, janela: { larg: number; alt: number }): a is BauAjuste =>
  !!a && Math.abs(a.larg - janela.larg) <= 2 && Math.abs(a.alt - janela.alt) <= 2

/** número que cabe na casa: inteiro a partir de 10, uma decimal até 10, dois algarismos abaixo de 1 */
function numCasa(v: number): string {
  const casas = v >= 10 ? 0 : v >= 1 ? 1 : Math.min(6, 1 - Math.floor(Math.log10(v)))
  return v.toLocaleString('pt-BR', { maximumFractionDigits: casas })
}

/** Moeda mostrada na casa: divino a partir de 1 div; abaixo disso, exaltado, caos e por fim divino. Só par direto. */
export function precoDaCasa(p: PrecoCambio | undefined): { texto: string; moeda?: RefMoeda } {
  const t = p?.taxas
  const moeda: RefMoeda | undefined = !t ? undefined : t.divine && t.divine.media >= 1 ? 'divine' : t.exalted ? 'exalted' : t.chaos ? 'chaos' : t.divine ? 'divine' : undefined
  if (!moeda) return { texto: '—' }
  return { texto: `${numCasa(t![moeda]!.media)} ${{ divine: 'div', exalted: 'ex', chaos: 'chaos' }[moeda]}`, moeda }
}

export function casasNaTela(casas: BauCasa[], aj: BauAjuste, tab: CambioTabela | undefined, pt: boolean): BauCasaTela[] {
  const porId = new Map((tab?.itens ?? []).map((p) => [p.id, p]))
  return casas.map((c) => ({
    x: aj.ox + c.x * aj.k, y: aj.oy + c.y * aj.k, l: c.l * aj.k, a: c.a * aj.k,
    nome: (pt && c.pt) || c.en, ...precoDaCasa(porId.get(c.id)), ...(c.some ? { some: true as const } : {})
  }))
}
