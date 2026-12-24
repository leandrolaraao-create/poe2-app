// Fase 15a/15b: árvore automática. Ordem: (1) nós da ascensão com os pontos de ascensão que a pessoa diz ter,
// (2) nós da árvore com os pontos livres, (3) trocas de nós fracos. Cada passo do motor pega o nó que mais ajuda nas
// metas e, com as metas batidas, o de maior nota por ponto. Estimativa gulosa: não é prova de que é a melhor árvore.
import { travaCargas, type ExigeCargas } from './cargas'
import type { TreeAttrStep, TreeAutoStep, TreeMetas, TreeSwapStep } from './montar'
import type { Medida } from './treeSolver'

export interface TreeAutoParams {
  budget: number
  /** pontos de ascensão livres (os que a pessoa diz ter menos os já usados); 0 = não mexe na ascensão */
  ascBudget?: number
  /** quantas trocas de nós fracos tentar depois (0 = nenhuma) */
  maxSwaps?: number
  /** 15g: refazer a ascensão do zero, em cada uma destas ascensões da classe; fica a melhor medida (ascBudget = todos
   * os pontos de ascensão que a pessoa diz ter) */
  ascEscolha?: { ids: number[] }
  /** 15e: nós travados (peças-chave) que as trocas não tiram */
  lock?: number[]
  maxDist?: number
  /** varredura por mecânica (Leandro 18/12): notáveis e chaves que tocam as mecânicas da skill X entram até 10 pontos */
  varredura?: boolean
  tracks: { group: number; active: number }[]
  pesos: { dano: number; defesa: number }
  metas: TreeMetas
}
export interface TreeAutoPasso {
  /** atributo: troca a escolha de um nó de atributo já pego (custo 0; `de` = escolha de antes) */
  tipo: 'ascensao' | 'arvore' | 'troca' | 'atributo'
  id: number; name?: string; attr?: number; de?: number; cost: number; path: number[]; modo: 'meta' | 'nota'; nota?: number; longe?: boolean; semMetaPerto?: boolean
  /** notável ou chave que toca as mecânicas da skill X (varredura por mecânica), pego além do alcance */
  varredura?: boolean
  /** troca: o nó tirado e o que saiu junto, com os pontos devolvidos */
  remove?: number; removed?: number[]; refund?: number
  after: Record<string, number>; dps: (number | false)[]
}
export interface TreeAutoResult {
  /** E1: a skill exige cargas e a build não tem o nó que tira a exigência (o PoB não confere) */
  avisoCargas?: string
  passos: TreeAutoPasso[]
  gastos: number
  budget: number
  ascGastos: number
  ascBudget: number
  /** por que parou cada parte */
  motivo: string
  motivoAsc?: string
  motivoTrocas?: string
  metaFalta: boolean
  /** pontos que as trocas devolveram a mais e quantos deles voltaram para a árvore */
  devolvidos?: number
  devolvidosGastos?: number
  /** 15g: cada ascensão testada do zero (medida pelo PoB contra a build de partida) e a escolhida */
  ascEscolha?: { escolhida: number; nome?: string; tentativas: { id: number; nome: string; nota?: number; falta: number; nos: number; motivo?: string; /** nós da ascensão que a árvore normal precisa (ficaram) */ mantidos: number; /** nós da árvore normal que saem com a troca de ascensão */ perdidos: number }[] }
  cancelled?: boolean
}
type StepParams = Omit<TreeAutoParams, 'ascBudget' | 'maxSwaps' | 'lock' | 'ascEscolha'> & { asc?: boolean }
type AttrParams = { lock?: number[]; tracks: TreeAutoParams['tracks']; pesos: TreeAutoParams['pesos']; metas: TreeMetas }
type SwapParams = { free: number; maxDist?: number; skip?: string[]; lock?: number[]; tracks: TreeAutoParams['tracks']; pesos: TreeAutoParams['pesos']; metas: TreeMetas }
export interface Req {
  (cmd: 'tree_auto_step', p: StepParams): Promise<TreeAutoStep>
  (cmd: 'tree_swap_step', p: SwapParams): Promise<TreeSwapStep>
  (cmd: 'tree_attr_step', p: AttrParams): Promise<TreeAttrStep>
  (cmd: 'asc_set', p: { ascendClassId: number }): Promise<{ ascMantidos?: number[] | Record<string, never>; ascPerdidos?: number[] | Record<string, never> }>
  (cmd: 'asc_list', p: Record<string, never>): Promise<{ current?: number; ascendancies: { id: number; name: string }[] | Record<string, never> }>
  (cmd: 'tree_alloc', p: { id: number; attr?: number }): Promise<unknown>
  (cmd: 'export_xml', p: Record<string, never>): Promise<{ xml: string }>
  (cmd: 'load_xml', p: { xml: string }): Promise<unknown>
  (cmd: 'tree_measure', p: { tracks: TreeAutoParams['tracks']; pesos: TreeAutoParams['pesos']; metas: TreeMetas; ref?: Record<string, number | undefined> }): Promise<Medida>
  (cmd: 'exige_cargas', p: { tracks: TreeAutoParams['tracks'] }): Promise<ExigeCargas>
  (cmd: 'tree_state', p: Record<string, never>): Promise<{ nodes: { id: number; alloc?: boolean }[] | Record<string, never> }>
}
const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])
const MAX_PASSOS = 80
/** trocas de escolha de nó de atributo por rodada (cada uma é medida pelo PoB) */
export const MAX_ATTR = 10

/** Requisito de atributo (metas.req): troca a escolha dos nós de atributo já pegos enquanto diminui a falta (ou, sem
 * falta, sobe a nota). Não gasta ponto. Regra por mecânica: vale para qualquer gema, item ou skill. */
export async function trocarAtributos(req: (cmd: 'tree_attr_step', p: AttrParams) => Promise<TreeAttrStep>, p: AttrParams, parar?: () => boolean): Promise<{ passos: TreeAutoPasso[]; motivo?: string; metaFalta?: boolean }> {
  const out: { passos: TreeAutoPasso[]; motivo?: string; metaFalta?: boolean } = { passos: [] }
  const vistos = new Set<string>()
  for (let i = 0; i < MAX_ATTR; i++) {
    if (parar?.()) break
    const s = await req('tree_attr_step', p)
    if (s.done || s.id === undefined || s.attr === undefined) { out.motivo = s.reason ?? 'parou'; out.metaFalta = !!s.metaFalta; break }
    out.passos.push({ tipo: 'atributo', id: s.id, ...(s.name ? { name: s.name } : {}), attr: s.attr, ...(s.de ? { de: s.de } : {}), cost: 0, path: [], modo: s.modo ?? 'nota', nota: s.nota, after: s.after ?? {}, dps: arr(s.dps) })
    out.metaFalta = !!s.metaFalta
    // o mesmo nó voltando para uma escolha que já teve: para (evita vai e volta)
    const k = `${s.id}:${s.attr}`
    if (vistos.has(k)) { out.motivo = 'parou: a mesma troca de atributo voltou'; break }
    vistos.add(k)
  }
  return out
}

export async function runTreeAuto(req: Req, p: TreeAutoParams, onProgress?: (r: { gastos: number; budget: number; passos: number; fase: string }) => void, cancelled?: () => boolean): Promise<TreeAutoResult> {
  const ascBudget = Math.max(0, Math.floor(p.ascBudget ?? 0))
  const res: TreeAutoResult = { passos: [], gastos: 0, budget: p.budget, ascGastos: 0, ascBudget, motivo: 'sem pontos', metaFalta: false }
  const base = { maxDist: p.maxDist, tracks: p.tracks, pesos: p.pesos, metas: p.metas, ...(p.varredura ? { varredura: true } : {}) }
  const parar = () => { if (cancelled?.()) { res.cancelled = true; return true } return false }
  // E1: trocas não tiram o nó que libera a exigência de cargas da skill (Ancestral Bond), e a tela avisa quando falta
  if (p.tracks.length) {
    const cargas = travaCargas(await req('exige_cargas', { tracks: p.tracks }))
    if (cargas.lock.length) p = { ...p, lock: [...new Set([...(p.lock ?? []), ...cargas.lock])] }
    if (cargas.aviso) res.avisoCargas = cargas.aviso
  }
  // 1) ascensão (gulosa com os pontos livres; 15g: do zero em cada ascensão pedida, fica a melhor medida)
  const ascGuloso = async (pontos = ascBudget): Promise<{ passos: TreeAutoPasso[]; gastos: number; motivo?: string; metaFalta: boolean }> => {
    const o = { passos: [] as TreeAutoPasso[], gastos: 0, motivo: pontos > 0 ? 'sem pontos' : undefined as string | undefined, metaFalta: false }
    while (o.gastos < pontos && o.passos.length < MAX_PASSOS) {
      if (parar()) break
      onProgress?.({ gastos: o.gastos, budget: ascBudget, passos: res.passos.length + o.passos.length, fase: 'ascensão' })
      // ascensão: a árvore é pequena e o notável costuma ficar atrás de nós sem valor; olha até 8 pontos
      const s = await req('tree_auto_step', { ...base, maxDist: Math.max(base.maxDist ?? 3, 8), asc: true, budget: pontos - o.gastos })
      if (s.done || s.id === undefined) { o.motivo = s.reason ?? 'parou'; o.metaFalta = !!s.metaFalta; break }
      // E1: nós que se excluem (Neurological/Motoric Implants): pegar um solta o outro sem gastar ponto, e o passo
      // seguinte voltava ao primeiro até o teto de passos. Nó que já entrou nesta rodada encerra a parte.
      const repetido = o.passos.some((x) => x.id === s.id)
      o.passos.push(passo('ascensao', s))
      if (repetido) { o.motivo = 'parou: nós que se excluem (pegar um solta o outro)'; o.metaFalta = !!s.metaFalta; break }
      o.gastos += s.cost ?? 0
      o.metaFalta = !!s.metaFalta
    }
    return o
  }
  // nó travado que a troca de ascensão tirou (ex.: nó da ascensão que dá a skill principal) volta antes de seguir;
  // devolve quantos voltaram (nó da ascensão gasta ponto dela)
  const reporTravas = async () => {
    if (!p.lock?.length) return 0
    const pegos = new Set(arr((await req('tree_state', {})).nodes).filter((n) => n.alloc).map((n) => n.id))
    let n = 0
    for (const id of p.lock) if (!pegos.has(id)) { try { await req('tree_alloc', { id }); n++ } catch { /* não liga mais nessa ascensão */ } }
    return n
  }
  const ids = [...new Set(p.ascEscolha?.ids ?? [])]
  if (ids.length && ascBudget > 0) {
    const nomes = new Map(arr((await req('asc_list', {})).ascendancies).map((a) => [a.id, a.name]))
    const ref = await req('tree_measure', { tracks: p.tracks, pesos: p.pesos, metas: p.metas })
    const tent: { id: number; o: Awaited<ReturnType<typeof ascGuloso>>; m: Medida; mantidos: number[]; perdidos: number[] }[] = []
    // trocar de ascensão pode tirar nós da árvore normal (os que dependiam dela): cada tentativa parte da build de
    // partida (o XML guarda a Configuração; o foco fica no motor)
    const xml0 = (await req('export_xml', {})).xml
    for (const id of ids) {
      if (parar()) break
      if (tent.length) await req('load_xml', { xml: xml0 })
      onProgress?.({ gastos: tent.length, budget: ids.length, passos: 0, fase: `ascensão ${nomes.get(id) ?? id} do zero` })
      const st = await req('asc_set', { ascendClassId: id })
      const mantidos = arr(st.ascMantidos), perdidos = arr(st.ascPerdidos)
      const repostos = await reporTravas()
      // nós da ascensão que a árvore normal precisa ficam e gastam ponto
      const o = await ascGuloso(Math.max(0, ascBudget - mantidos.length - repostos))
      tent.push({ id, o, mantidos, perdidos, m: await req('tree_measure', { tracks: p.tracks, pesos: p.pesos, metas: p.metas, ref }) })
    }
    if (tent.length) {
      const melhor = (a: Medida, b: Medida) => a.falta < b.falta - 1e-9 || (Math.abs(a.falta - b.falta) <= 1e-9 && (a.nota ?? -Infinity) > (b.nota ?? -Infinity) + 1e-9)
      const best = tent.reduce((a, b) => (melhor(b.m, a.m) ? b : a))
      // o motor fica com a escolhida (refeita do zero com os mesmos nós)
      if (best !== tent.at(-1)) {
        // volta à build de partida e refaz a escolhida com os mesmos passos
        await req('load_xml', { xml: xml0 })
        await req('asc_set', { ascendClassId: best.id })
        await reporTravas()
        for (const x of best.o.passos) await req('tree_alloc', { id: x.id, ...(x.attr ? { attr: x.attr } : {}) })
      }
      res.passos.push(...best.o.passos)
      res.ascGastos = best.o.gastos + best.mantidos.length
      res.motivoAsc = best.o.motivo
      res.metaFalta = best.o.metaFalta
      res.ascEscolha = { escolhida: best.id, nome: nomes.get(best.id), tentativas: tent.map((t) => ({ id: t.id, nome: nomes.get(t.id) ?? String(t.id), nota: t.m.nota, falta: t.m.falta, nos: t.o.passos.length, motivo: t.o.motivo, mantidos: t.mantidos.length, perdidos: t.perdidos.length })) }
    }
  } else if (ascBudget > 0) {
    const o = await ascGuloso()
    res.passos.push(...o.passos)
    res.ascGastos = o.gastos
    res.motivoAsc = o.motivo
    res.metaFalta = o.metaFalta
  }
  // requisito de atributo: antes de gastar ponto, troca a escolha dos nós de atributo que já estão pegos (de graça)
  const attrBase = { tracks: p.tracks, pesos: p.pesos, metas: p.metas, ...(p.lock?.length ? { lock: p.lock } : {}) }
  if (p.metas.req && !res.cancelled) {
    onProgress?.({ gastos: 0, budget: p.budget, passos: res.passos.length, fase: 'atributos' })
    const a = await trocarAtributos(req, attrBase, parar)
    res.passos.push(...a.passos)
  }
  // 2) árvore
  while (!res.cancelled && res.gastos < p.budget && res.passos.length < MAX_PASSOS) {
    if (parar()) break
    onProgress?.({ gastos: res.gastos, budget: p.budget, passos: res.passos.length, fase: 'árvore' })
    const s = await req('tree_auto_step', { ...base, budget: p.budget - res.gastos })
    if (s.done || s.id === undefined) { res.motivo = s.reason ?? 'parou'; res.metaFalta = !!s.metaFalta; break }
    const repetido = res.passos.some((x) => x.tipo === 'arvore' && x.id === s.id)
    res.passos.push(passo('arvore', s))
    if (repetido) { res.motivo = 'parou: nós que se excluem (pegar um solta o outro)'; res.metaFalta = !!s.metaFalta; break }
    res.gastos += s.cost ?? 0
    res.metaFalta = !!s.metaFalta
  }
  // 3) trocas (os pontos que uma troca devolve a mais voltam para a árvore no fim)
  let sobra = 0
  const maxSwaps = Math.max(0, Math.floor(p.maxSwaps ?? 0))
  if (maxSwaps > 0 && !res.cancelled) res.motivoTrocas = `fez o máximo pedido (${maxSwaps})`
  for (let i = 0; i < maxSwaps && !res.cancelled && res.passos.length < MAX_PASSOS; i++) {
    if (parar()) break
    onProgress?.({ gastos: i, budget: maxSwaps, passos: res.passos.length, fase: 'trocas' })
    const s = await req('tree_swap_step', { ...base, free: Math.max(0, p.budget - res.gastos), ...(p.lock?.length ? { lock: p.lock } : {}) })
    if (s.done || s.add === undefined || s.remove === undefined) { res.motivoTrocas = s.reason ?? 'parou'; break }
    const cost = s.cost ?? 0
    res.passos.push({ tipo: 'troca', id: s.add, attr: s.attr ?? undefined, cost, path: arr(s.path), modo: 'nota', nota: s.nota,
      remove: s.remove, removed: arr(s.removed), refund: s.refund, after: s.after ?? {}, dps: arr(s.dps) })
    // a troca gasta os pontos devolvidos e, se precisar, os livres
    res.gastos += Math.max(0, cost - (s.refund ?? 0))
    sobra += Math.max(0, (s.refund ?? 0) - cost)
    res.metaFalta = !!s.metaFalta
  }
  // 4) pontos devolvidos a mais pelas trocas: mais nós da árvore
  res.devolvidos = sobra
  let gastoSobra = 0
  while (!res.cancelled && gastoSobra < sobra && res.passos.length < MAX_PASSOS) {
    if (parar()) break
    onProgress?.({ gastos: gastoSobra, budget: sobra, passos: res.passos.length, fase: 'pontos devolvidos' })
    const s = await req('tree_auto_step', { ...base, budget: sobra - gastoSobra })
    if (s.done || s.id === undefined) break
    res.passos.push(passo('arvore', s))
    gastoSobra += s.cost ?? 0
    res.metaFalta = !!s.metaFalta
  }
  res.devolvidosGastos = gastoSobra
  // requisito de atributo de novo no fim (os nós novos e as trocas mudam o que falta)
  if (p.metas.req && !res.cancelled && res.passos.some((x) => x.tipo !== 'atributo')) {
    onProgress?.({ gastos: res.gastos, budget: p.budget, passos: res.passos.length, fase: 'atributos' })
    const a = await trocarAtributos(req, attrBase, parar)
    res.passos.push(...a.passos)
    if (a.passos.length) res.metaFalta = !!a.metaFalta
  }
  if (res.cancelled) res.motivo = 'cancelado'
  return res
}

function passo(tipo: 'ascensao' | 'arvore', s: TreeAutoStep): TreeAutoPasso {
  return { tipo, id: s.id!, ...(s.name ? { name: s.name } : {}), attr: s.attr ?? undefined, cost: s.cost ?? 0, path: arr(s.path), modo: s.modo ?? 'nota', nota: s.nota,
    longe: s.longe || undefined, semMetaPerto: s.semMetaPerto || undefined, varredura: s.varredura || undefined, after: s.after ?? {}, dps: arr(s.dps) }
}
