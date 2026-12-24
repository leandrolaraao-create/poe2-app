// Fase 15 (solver): a árvore inteira de uma vez, por programação inteira (HiGHS). O motor mede cada nó sozinho no PoB
// (tree_model); o solver escolhe o conjunto ligado de nós que dá a maior soma de notas dentro dos pontos, com as metas
// como restrição (quem falta paga uma multa alta). Somar o efeito de cada nó sozinho é uma aproximação (nós que se
// multiplicam ou passam do limite de resistência não somam), por isso a árvore escolhida é aplicada no motor e medida
// de verdade, e o laço refaz o modelo em volta dela algumas vezes. Fica a melhor medida, nunca pior que a de partida.
import { travaCargas, type ExigeCargas } from './cargas'
import type { MetaKey, TreeAttrStep, TreeMetas } from './montar'
import { trocarAtributos } from './treeAuto'

export type Med = Partial<Record<string, number>> & { nota?: number }
export interface ModelNode {
  id: number
  alloc?: boolean
  start?: boolean
  linked: number[]
  attribute?: boolean
  /** escolha do nó de atributo pego (1..3) */
  attr?: number
  free?: boolean
  /** nó pego num conjunto de arma (1 ou 2): o PoB conta esses pontos à parte e nó normal não passa por ele */
  ws?: number | boolean
  /** o PoB deixa pegar sem ligação (joia ou ascensão "can be Allocated without being connected"): quem dá isso */
  salto?: number[]
  /** pego, mas não se liga ao início (build de outra versão da árvore): pode ficar ou sair, não é caminho */
  solto?: boolean
  dist?: number
  sem?: Med
  com?: Med
  opcoes?: Med[]
}
export interface TreeModel { base: Med; nodes: ModelNode[]; used: number }
export interface Escolha { id: number; attr?: number }
export interface SolveOut { status: string; cols: Record<string, number> }
/** tempo: limite em segundos para esta chamada (sem ele, o de quem montou a função) */
export type Solve = (lp: string, tempo?: number) => Promise<SolveOut>
/** começo da mensagem de quando a chamada ao solver passou do tempo e foi parada */
export const PASSOU = 'o solver passou do tempo e foi parado'

export interface SolverOpts {
  /** 'livres': só os pontos livres, a árvore de hoje fica; 'zero': refaz a árvore inteira com os mesmos pontos */
  modo: 'livres' | 'zero'
  /** livres: pontos a gastar; zero: pontos da árvore toda (usados + livres) */
  budget: number
  metas: TreeMetas & { req?: boolean }
  /** nós que ficam (peças travadas) */
  lock?: number[]
  /** modo "livres": a árvore de partida (não sai); sem isto, os nós pegos de agora */
  raiz?: number[]
  /** zero: no máximo quantos nós pegos de agora saem nesta rodada (a soma dos nós sozinhos só vale perto da árvore medida) */
  maxSaem?: number
}

const RES = ['Fire', 'Cold', 'Lightning', 'Chaos'] as const
const MULTA = 1000
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

/** quanto cada meta passa ou falta (negativo = falta), em fração do alvo, como a falta da árvore automática */
interface Meta { nome: string; g: (m: Med) => number | undefined; /** E5b: peso da meta escolhido pela pessoa (padrão 1) */ peso?: number }
export function metasDe(metas: SolverOpts['metas'], base: Med): Meta[] {
  const out: Meta[] = []
  const peso = (k: MetaKey) => { const w = metas.pesos?.[k]; return typeof w === 'number' && w >= 0 ? w : 1 }
  for (const e of metas.res ?? []) {
    // limite = resistência final + o que falta (vale passando ou não do limite); total = sem o limite
    const max = (num(base[`${e}Resist`]) ?? 0) + (num(base[`Missing${e}Resist`]) ?? 0)
    if (!RES.includes(e) || max <= 0) continue
    out.push({ nome: `res${e}`, peso: peso('res'), g: (m) => { const t = num(m[`${e}ResistTotal`]), mx = (num(m[`${e}Resist`]) ?? NaN) + (num(m[`Missing${e}Resist`]) ?? NaN); return t === undefined || !Number.isFinite(mx) ? undefined : (t - mx) / max } })
  }
  for (const [k, key] of [['life', 'Life'], ['mana', 'Mana'], ['es', 'EnergyShield'], ['dps', 'CombinedDPS'], ['tempo', 'EHPSurvivalTime'], ['manaSeg', 'SegundosDeMana']] as const) {
    const alvo = num(metas[k])
    if (alvo && alvo > 0) out.push({ nome: k, peso: peso(k), g: (m) => { const v = num(m[key]); return v === undefined ? undefined : (v - alvo) / alvo } })
  }
  // E5b: spirit livre mínimo (0 = nunca negativo), em fração de 100 de spirit ou do alvo, como a árvore automática
  const sp = num(metas.spirit)
  if (sp !== undefined && sp >= 0) out.push({ nome: 'spirit', peso: peso('spirit'), g: (m) => { const v = num(m.SpiritUnreserved); return v === undefined ? undefined : (v - sp) / Math.max(100, sp) } })
  if (metas.req) {
    for (const a of ['Str', 'Dex', 'Int'] as const) {
      const req = num(base[`Req${a}`])
      if (req && req > 0) out.push({ nome: `req${a}`, g: (m) => { const v = num(m[a]), r = num(m[`Req${a}`]); return v === undefined || r === undefined ? undefined : (v - r) / req } })
    }
  }
  return out
}

interface Var { name: string; node: ModelNode; attr?: number; cost: number; valor: number; ef: number[] }

/** o modelo em formato LP (CPLEX), com as restrições de ligação dadas (cortes) */
export interface Montado {
  vars: Var[]
  porNo: Map<number, Var[]>
  raiz: Set<number>
  fixos: Set<number>
  metas: Meta[]
  base: Med
  /** nós dentro do alcance (podem entrar) */
  dentro: Map<number, ModelNode>
  semValor: number
  /** nós pegos na raiz que estão só por "sem ligação" */
  salto: Map<number, boolean>
  todos: Map<number, ModelNode>
  /** grupos de nós de conjunto de arma que o solver precisa manter ligados: os vizinhos normais de cada grupo */
  gruposArma: number[][]
}

export function montar(model: TreeModel, o: SolverOpts): Montado {
  const nodes = new Map(model.nodes.map((n) => [n.id, n]))
  const base = model.base
  const metas = metasDe(o.metas, base)
  const lock = new Set(o.lock ?? [])
  // raiz: o início da classe; no modo "livres" também a árvore de hoje (não sai)
  const raiz = new Set<number>()
  const raizLivres = o.raiz ? new Set(o.raiz) : undefined
  for (const n of model.nodes) {
    if (n.start && n.alloc) raiz.add(n.id)
    if (n.alloc && o.modo === 'livres' && (!raizLivres || raizLivres.has(n.id) || n.ws)) raiz.add(n.id)
  }
  // nós ao alcance: distância pela árvore a partir da raiz até os pontos
  const dist = new Map<number, number>()
  const fila: number[] = []
  for (const r of raiz) { dist.set(r, 0); fila.push(r) }
  for (let i = 0; i < fila.length; i++) {
    const u = fila[i]!, du = dist.get(u)!
    if (du >= o.budget || (nodes.get(u)?.alloc && nodes.get(u)?.salto) || nodes.get(u)?.ws || nodes.get(u)?.solto) continue
    for (const v of nodes.get(u)?.linked ?? []) {
      const nv = nodes.get(v)
      if (!nv || nv.start || nv.ws || nv.solto || dist.has(v)) continue
      dist.set(v, du + (nv.free ? 0 : 1))
      fila.push(v)
    }
  }
  const dentro = new Map<number, ModelNode>()
  for (const [id] of dist) if (!raiz.has(id)) dentro.set(id, nodes.get(id)!)
  // pegos sem ligação: entram se a fonte está na raiz ou ao alcance
  // zero: os nós de conjunto de arma ficam (pontos à parte), mas precisam continuar ligados; os soltos podem ficar ou sair
  for (const n of model.nodes) if ((n.ws || n.solto) && n.alloc && !raiz.has(n.id)) dentro.set(n.id, n)
  for (const n of model.nodes) if (n.salto && !raiz.has(n.id) && !n.start && n.salto.some((f) => raiz.has(f) || dist.has(f) || !nodes.has(f))) dentro.set(n.id, n)
  const vars: Var[] = []
  const porNo = new Map<number, Var[]>()
  const fixos = new Set<number>()
  let semValor = 0
  const efeito = (m: Med | undefined, sinal: 1 | -1): number[] => metas.map((mt) => {
    const gb = mt.g(base), gm = m ? mt.g(m) : undefined
    return gb === undefined || gm === undefined ? 0 : sinal * (gm - gb)
  })
  for (const n of dentro.values()) {
    const cost = n.free || n.ws ? 0 : 1
    const lista: Var[] = []
    if (n.alloc) {
      // pego hoje: ficar vale o que se perde ao tirar
      const nota = num(n.sem?.nota)
      if (n.sem && nota === undefined) semValor++
      lista.push({ name: `x${n.id}`, node: n, attr: n.attr, cost, valor: nota === undefined ? 0 : -nota, ef: efeito(n.sem, -1) })
      if (lock.has(n.id) || n.ws) fixos.add(n.id)
    } else if (n.opcoes?.length) {
      n.opcoes.forEach((m, k) => {
        const nota = num(m?.nota)
        lista.push({ name: `y${n.id}_${k + 1}`, node: n, attr: k + 1, cost, valor: nota ?? 0, ef: efeito(m, 1) })
      })
    } else {
      const nota = num(n.com?.nota)
      if (n.com && nota === undefined) semValor++
      lista.push({ name: `x${n.id}`, node: n, cost, valor: nota ?? 0, ef: efeito(n.com, 1) })
    }
    vars.push(...lista)
    porNo.set(n.id, lista)
  }
  const salto = new Map<number, boolean>()
  for (const r of raiz) if (nodes.get(r)?.alloc && nodes.get(r)?.salto) salto.set(r, true)
  // grupos de nós de conjunto de arma em "dentro" (zero): ligados pelo mesmo conjunto
  const gruposArma: number[][] = []
  const vistoWs = new Set<number>()
  for (const n of dentro.values()) {
    if (!n.ws || vistoWs.has(n.id)) continue
    const grupo = [n.id]
    vistoWs.add(n.id)
    for (let i = 0; i < grupo.length; i++) for (const l of nodes.get(grupo[i]!)?.linked ?? []) { const nl = nodes.get(l); if (nl?.ws === n.ws && nl.alloc && dentro.has(l) && !vistoWs.has(l)) { vistoWs.add(l); grupo.push(l) } }
    const viz = [...new Set(grupo.flatMap((g) => nodes.get(g)?.linked ?? []))].filter((l) => !nodes.get(l)?.ws)
    // encosta no início (ou num nó normal da raiz), ou algum do grupo entra "sem ligação": já ligado
    if (viz.some((l) => raiz.has(l) && !nodes.get(l)?.salto) || grupo.some((g) => nodes.get(g)?.salto)) continue
    gruposArma.push(viz.filter((l) => dentro.has(l)))
  }
  return { vars, porNo, raiz, fixos, metas, base, dentro, semValor, salto, todos: nodes, gruposArma }
}

const f = (v: number): string => {
  const s = Math.abs(v) < 1e-12 ? '0' : Number(v.toPrecision(12)).toString()
  return s.includes('e') ? v.toFixed(12) : s
}
function soma(termos: [number, string][]): string {
  const out: string[] = []
  termos.forEach(([c, n], i) => {
    const t = `${c < 0 ? '-' : i === 0 ? '' : '+'} ${f(Math.abs(c))} ${n}`
    out.push(i > 0 && i % 8 === 0 ? `\n  ${t}` : t)
  })
  return out.length ? out.join(' ') : '0 x_zero'
}
/** nó pego que só está na árvore por "sem ligação": não serve de caminho para os vizinhos */
const puroSalto = (m: Montado, id: number): boolean => m.raiz.has(id) && !!m.salto.get(id)
/** nó que não serve de caminho para um nó normal: "sem ligação" ou de conjunto de arma */
const naoCaminho = (m: Montado, id: number): boolean => puroSalto(m, id) || !!m.todos.get(id)?.ws || !!m.todos.get(id)?.solto
/** já ligado: vizinho na raiz que serve de caminho */
const ligaRaiz = (m: Montado, n: ModelNode): boolean => n.linked.some((l) => m.raiz.has(l) && !naoCaminho(m, l))
/** soma das variáveis de um nó (1 se o nó entra) */
const termosNo = (m: Montado, id: number, c = 1): [number, string][] => (m.porNo.get(id) ?? []).map((v) => [c, v.name])
/** nó que pode entrar "sem ligação" tem uma variável b (entrou assim); entrou assim = não é caminho de ninguém */
const temB = (m: Montado, id: number): boolean => !!m.dentro.get(id)?.salto?.length
/** "entrou ligado de verdade" (serve de caminho): x − b */
const termosLiga = (m: Montado, id: number, c = 1): [number, string][] => [...termosNo(m, id, c), ...(temB(m, id) ? [[-c, `b${id}`] as [number, string]] : [])]
/** nó i entra ligado por um dos vizinhos (ou "sem ligação"): x_i − b_i − Σ liga(vizinho) ≤ 0 */
const ligacao = (m: Montado, nome: string, i: number, viz: number[]): string =>
  ` ${nome}: ${soma([...termosLiga(m, i), ...viz.filter((l) => !naoCaminho(m, l) && m.dentro.has(l)).flatMap((l) => termosLiga(m, l, -1))])} <= 0`

export function lpDe(m: Montado, o: SolverOpts, cortes: { i: number; borda: number[] }[], camadas?: Map<number, number[]>): string {
  const L: string[] = ['Maximize', ` obj: ${soma([...m.vars.map((v) => [v.valor, v.name] as [number, string]).filter(([c]) => c !== 0), ...m.metas.map((mt) => [-MULTA * (mt.peso ?? 1), `s_${mt.nome}`] as [number, string]).filter(([c]) => c !== 0)])}`, 'Subject To']
  let k = 0
  // pontos
  const custo = m.vars.filter((v) => v.cost > 0).map((v) => [v.cost, v.name] as [number, string])
  L.push(` pontos: ${soma(custo)} <= ${o.budget}`)
  // uma escolha por nó de atributo
  for (const [id, vs] of m.porNo) if (vs.length > 1) L.push(` um${id}: ${soma(vs.map((v) => [1, v.name]))} <= 1`)
  // "sem ligação": só se o nó entra e a fonte (joia/chave/ascensão) está pega
  const bs: string[] = []
  for (const [id, n] of m.dentro) {
    if (!n.salto?.length) continue
    bs.push(`b${id}`)
    L.push(` bx${id}: ${soma([[1, `b${id}`], ...termosNo(m, id, -1)])} <= 0`)
    if (!n.salto.some((f) => m.raiz.has(f) || !m.todos.has(f))) L.push(` bf${id}: ${soma([[1, `b${id}`], ...n.salto.filter((f) => m.dentro.has(f)).flatMap((f) => termosNo(m, f, -1))])} <= 0`)
  }
  // ligação: quem entra precisa de um vizinho que entra ligado (ou da raiz, ou "sem ligação")
  for (const [id, n] of m.dentro) if (!n.ws && !n.solto && !ligaRaiz(m, n)) L.push(ligacao(m, `v${id}`, id, n.linked))
  // conjunto de arma (zero): cada grupo ligado do mesmo conjunto encosta num nó normal que entra (ou no início)
  m.gruposArma.forEach((viz, j) => { if (viz.length) L.push(` w${j}: ${soma(viz.flatMap((l) => termosLiga(m, l)))} >= 1`) })
  // modelo em camadas: vizinho mais perto da raiz
  if (camadas) for (const [id, pais] of camadas) L.push(ligacao(m, `c${id}`, id, pais))
  for (const c of cortes) L.push(ligacao(m, `k${k++}`, c.i, c.borda))
  // poucas mudanças por rodada: dos nós pegos que podem sair, saem no máximo maxSaem
  if (o.maxSaem !== undefined) {
    const pegos = m.vars.filter((v) => v.node.alloc && !m.fixos.has(v.node.id))
    if (pegos.length > o.maxSaem) L.push(` saem: ${soma(pegos.map((v) => [1, v.name]))} >= ${pegos.length - o.maxSaem}`)
  }
  // metas: hoje + o que muda ≥ 0, ou paga a multa (s ≥ 0)
  m.metas.forEach((mt, j) => {
    const gb = mt.g(m.base) ?? 0
    // nó pego hoje que sai tira o efeito dele: g = gb + Σ ef·x − Σ_{pegos} ef (o "ef" dos pegos é o que ele dá ficando)
    let cte = gb
    for (const v of m.vars) if (v.node.alloc) cte -= v.ef[j] ?? 0
    const t = m.vars.map((v) => [v.ef[j], v.name] as [number, string]).filter(([c]) => Math.abs(c) > 1e-12)
    L.push(` m_${mt.nome}: ${soma([...t, [1, `s_${mt.nome}`]])} >= ${f(-cte)}`)
  })
  L.push('Bounds')
  for (const v of m.vars) L.push(m.fixos.has(v.node.id) ? ` ${v.name} = 1` : ` 0 <= ${v.name} <= 1`)
  for (const b of bs) L.push(` 0 <= ${b} <= 1`)
  for (const mt of m.metas) L.push(` s_${mt.nome} >= 0`)
  L.push('Binary', ...chunk([...m.vars.filter((v) => !m.fixos.has(v.node.id)).map((v) => v.name), ...bs]), 'End')
  return L.join('\n')
}
const chunk = (xs: string[]): string[] => { const out: string[] = []; for (let i = 0; i < xs.length; i += 10) out.push(' ' + xs.slice(i, i + 10).join(' ')); return out }

/** pedaços da escolha que não se ligam à raiz. Quem entrou "sem ligação" (b = 1) fica, mas não é caminho. */
function soltos(m: Montado, ids: Set<number>, viaSalto: Set<number>): number[][] {
  const visto = new Set<number>()
  const pode = (l: number) => ids.has(l) && !naoCaminho(m, l) && !viaSalto.has(l)
  const fila = [...m.raiz].filter((r) => !naoCaminho(m, r))
  fila.forEach((r) => visto.add(r))
  for (let i = 0; i < fila.length; i++) for (const l of m.dentro.get(fila[i]!)?.linked ?? lista(m, fila[i]!)) if (pode(l) && !visto.has(l)) { visto.add(l); fila.push(l) }
  const out: number[][] = []
  for (const id of ids) {
    if (visto.has(id) || !pode(id)) continue  // conjunto de arma, solto e "sem ligação" não precisam de caminho aqui
    const comp = [id]
    visto.add(id)
    for (let i = 0; i < comp.length; i++) for (const l of m.dentro.get(comp[i]!)?.linked ?? []) if (pode(l) && !visto.has(l)) { visto.add(l); comp.push(l) }
    out.push(comp)
  }
  return out
}
// vizinhos de um nó da raiz (que não está em "dentro")
let vizRaiz: Map<number, number[]> | undefined
const lista = (_m: Montado, id: number): number[] => vizRaiz?.get(id) ?? []

export interface Rodada { escolha: Escolha[]; valor: number; /** o que o modelo prevê de mudança na nota (valor − o da árvore de agora) */ ganho?: number; status: string; cortes: number; metodo: 'exato' | 'camadas'; segundos: number }

/** resolve o modelo. 1º o modelo em camadas (cada nó escolhido precisa de um vizinho escolhido mais perto da raiz:
 * sempre ligado e rápido, mas não vê árvores que dão volta). Depois, enquanto houver tempo, o modelo exato: só "tem um
 * vizinho escolhido", mais cortes para cada pedaço solto, até a escolha ficar toda ligada. Fica o melhor dos dois. */
export async function resolver(model: TreeModel, o: SolverOpts, solve: Solve, tempoExato = 20): Promise<Rodada & { montado: Montado }> {
  const t0 = Date.now()
  const m = montar(model, o)
  vizRaiz = new Map(model.nodes.filter((n) => m.raiz.has(n.id)).map((n) => [n.id, n.linked]))
  const ler = (r: SolveOut): { ids: Set<number>; viaSalto: Set<number>; escolha: Escolha[]; valor: number } => {
    const ids = new Set<number>()
    const escolha: Escolha[] = []
    let valor = 0
    for (const v of m.vars) {
      if ((r.cols[v.name] ?? 0) > 0.5) {
        ids.add(v.node.id)
        escolha.push({ id: v.node.id, ...(v.node.attribute ? { attr: v.attr } : {}) })
        valor += v.valor
      }
    }
    const viaSalto = new Set([...ids].filter((id) => temB(m, id) && (r.cols[`b${id}`] ?? 0) > 0.5))
    return { ids, viaSalto, escolha, valor }
  }
  // camadas: 1º só pelos nós pegos de agora (assim a árvore de agora cabe no modelo), depois o resto
  const dist = new Map<number, number>()
  const fila = [...m.raiz].filter((r) => !naoCaminho(m, r))
  fila.forEach((r) => dist.set(r, 0))
  for (const soPegos of [true, false]) {
    const q = soPegos ? fila : [...dist.keys()].sort((a, b) => dist.get(a)! - dist.get(b)!)
    for (let i = 0; i < q.length; i++) {
      for (const l of m.dentro.get(q[i]!)?.linked ?? lista(m, q[i]!)) {
        const nl = m.dentro.get(l)
        if (nl && !dist.has(l) && !naoCaminho(m, l) && (!soPegos || nl.alloc)) { dist.set(l, dist.get(q[i]!)! + 1); q.push(l) }
      }
    }
  }
  const camadas = new Map<number, number[]>()
  for (const [id, n] of m.dentro) {
    if (n.ws || n.solto || ligaRaiz(m, n)) continue
    const d = dist.get(id)
    // sem distância: só entra "sem ligação"
    camadas.set(id, d === undefined ? [] : n.linked.filter((l) => (dist.get(l) ?? Infinity) < d))
  }
  const rc = await solve(lpDe(m, o, [], camadas))
  if (rc.status !== 'Optimal') throw new Error(`o solver não achou árvore (${rc.status})`)
  let melhor: Rodada = { ...ler(rc), status: rc.status, cortes: 0, metodo: 'camadas', segundos: 0 }
  // exato por cortes, com limite de tempo
  const cortes: { i: number; borda: number[] }[] = []
  while ((Date.now() - t0) / 1000 < tempoExato) {
    // cada chamada só tem o tempo que sobra; passou do tempo (ou a thread foi parada): fica o melhor até aqui
    const resta = Math.max(1, Math.ceil(tempoExato - (Date.now() - t0) / 1000))
    let r: SolveOut
    try { r = await solve(lpDe(m, o, cortes), resta) } catch { break }
    if (r.status !== 'Optimal') break
    const l = ler(r)
    const comps = soltos(m, l.ids, l.viaSalto)
    if (!comps.length) {
      if (l.valor >= melhor.valor - 1e-9) melhor = { ...l, status: r.status, cortes: cortes.length, metodo: 'exato', segundos: 0 }
      break
    }
    // o valor do modelo com cortes só desce: se já não passa o das camadas, as camadas ganham
    if (l.valor <= melhor.valor + 1e-9) break
    for (const c of comps) {
      const dentroC = new Set(c)
      const borda = [...new Set(c.flatMap((id) => m.dentro.get(id)?.linked ?? []))].filter((x) => !dentroC.has(x))
      for (const i of c) cortes.push({ i, borda })
    }
  }
  const { escolha, valor, status, cortes: nc, metodo } = melhor
  const hoje = m.vars.filter((v) => v.node.alloc).reduce((a, v) => a + v.valor, 0)
  return { escolha, valor, ganho: valor - hoje, status, cortes: nc, metodo, segundos: (Date.now() - t0) / 1000, montado: m }
}

// ------------------------------------------------------------------------------------------------------------------
// O laço com o PoB: modelo → solver → aplica no motor → mede de verdade → refaz o modelo em volta da árvore nova.
export interface SolverReq {
  (cmd: 'tree_model', p: { tracks: Track[]; pesos: Pesos; maxDist?: number; fixos?: number[]; fixosPegos?: boolean }): Promise<TreeModel>
  (cmd: 'tree_set', p: { nodes: Escolha[]; soltosOk?: number[] }): Promise<unknown>
  (cmd: 'tree_measure', p: { tracks: Track[]; pesos: Pesos; metas: SolverOpts['metas']; ref?: Med }): Promise<Medida>
  (cmd: 'exige_cargas', p: { tracks: Track[] }): Promise<ExigeCargas>
  (cmd: 'tree_attr_step', p: { tracks: Track[]; pesos: Pesos; metas: SolverOpts['metas']; lock?: number[] }): Promise<TreeAttrStep>
}
type Track = { group: number; active: number }
type Pesos = { dano: number; defesa: number }
export type Medida = Med & { falta: number; used: number }
export interface SolverRodada { n: number; metodo: 'exato' | 'camadas'; estimada: number; real?: number; falta?: number; erro?: string; mudou: number; segundos: number
  /** zero: no máximo quantos nós saíam nesta rodada; global = todos podiam mudar */
  maxSaem?: number; global?: boolean; melhorou?: boolean }
export interface SolverResult {
  /** E1: a skill exige cargas e a build não tem o nó que tira a exigência (o PoB não confere) */
  avisoCargas?: string
  /** rodadas em que o solver passou do tempo e foi parado (a árvore final é a melhor das outras rodadas) */
  passouTempo?: number
  modo: SolverOpts['modo']
  budget: number
  antes: Medida
  depois: Medida
  /** a árvore final (nós da árvore normal, sem o início da classe e sem a ascensão) */
  arvore: Escolha[]
  entrou: Escolha[]
  saiu: number[]
  /** nó de atributo que ficou e trocou de escolha */
  trocouAttr: Escolha[]
  rodadas: SolverRodada[]
  melhorou: boolean
  semValor: number
  /** nós pegos que não se ligam ao início da classe na árvore do PoB (build de outra versão da árvore?) */
  soltos: number
  cancelled?: boolean
}
export interface SolverParams { modo: SolverOpts['modo']; livres: number; tracks: Track[]; pesos: Pesos; metas: SolverOpts['metas']; lock?: number[]; rodadas?: number; tempoExato?: number; maxSaem?: number }

/** só a frase do erro do motor (sem arquivo, linha e pilha) */
const limpo = (msg: string): string => (msg.split('\n')[0] ?? msg).replace(/^.*?\.lua:\d+: /, '')
const chave = (xs: Escolha[]): string => xs.map((x) => `${x.id}:${x.attr ?? ''}`).sort().join(',')
const melhor = (a: Medida, b: Medida): boolean => a.falta < b.falta - 1e-9 || (Math.abs(a.falta - b.falta) <= 1e-9 && (a.nota ?? -Infinity) > (b.nota ?? -Infinity) + 1e-9)

export async function runTreeSolver(req: SolverReq, solve: Solve, p: SolverParams, onProgress?: (s: { fase: string; rodada: number; rodadas: number }) => void, cancelled?: () => boolean): Promise<SolverResult> {
  const rodadas = Math.max(1, Math.min(10, Math.floor(p.rodadas ?? (p.modo === 'zero' ? 8 : 3))))
  const base = { tracks: p.tracks, pesos: p.pesos }
  // E1: o nó que tira a exigência de cargas da skill (Ancestral Bond) fica travado quando a build já o tem
  const cargas = travaCargas(await req('exige_cargas', { tracks: p.tracks }))
  if (cargas.lock.length) p = { ...p, lock: [...new Set([...(p.lock ?? []), ...cargas.lock])] }
  onProgress?.({ fase: 'medindo a árvore de agora', rodada: 0, rodadas })
  const antes = await req('tree_measure', { ...base, metas: p.metas })
  const ref: Med = { ...antes }
  const medir = () => req('tree_measure', { ...base, metas: p.metas, ref })
  const a0 = await medir()
  // árvore de partida (a 1ª medida do modelo diz quais nós estão pegos)
  let inicio: Escolha[] = []
  let raiz: number[] = []
  let fixosNo: ModelNode[] = []
  let soltosOk: number[] = []
  let budget = 0
  const res: SolverResult = { ...(cargas.aviso ? { avisoCargas: cargas.aviso } : {}), modo: p.modo, budget: 0, antes: a0, depois: a0, arvore: [], entrou: [], saiu: [], trocouAttr: [], rodadas: [], melhorou: false, semValor: 0, soltos: 0 }
  let best = { arvore: [] as Escolha[], med: a0 }
  /** melhor de todas (a global entra aqui); "best" é a base das rodadas locais */
  let melhorTodas = best
  const vistos = new Set<string>()
  // zero: 1ª rodada global (todos os nós podem mudar). Depois rodadas locais a partir da árvore de agora: cada uma
  // muda poucos nós em volta da melhor medida (a soma dos nós sozinhos erra longe dela); melhorou: segue do mesmo
  // tamanho; não melhorou: metade das mudanças. Fica a melhor medida de todas.
  const K0 = Math.max(2, Math.floor(p.maxSaem ?? 12))
  let K: number | undefined
  let motorEm = ''
  let modeloGuardado: TreeModel | undefined
  const ir = async (arv: Escolha[]) => { const k = chave(arv); if (motorEm !== k) { await req('tree_set', { nodes: arv, soltosOk }); motorEm = k } }
  const total = p.modo === 'zero' ? rodadas + 1 : rodadas
  for (let n = 1; n <= total; n++) {
    if (cancelled?.()) { res.cancelled = true; break }
    const t0 = Date.now()
    const global = p.modo === 'zero' && n === 1
    let model: TreeModel
    let pegos: ModelNode[]
    if (modeloGuardado) { model = modeloGuardado; modeloGuardado = undefined }
    else {
      if (n > 1) await ir(best.arvore)
      onProgress?.({ fase: 'o PoB mede cada nó da árvore', rodada: n, rodadas: total })
      model = await req('tree_model', { ...base, maxDist: p.modo === 'livres' ? Math.max(1, p.livres) : global ? 999 : K! + 1, ...(raiz.length ? { fixos: raiz } : {}), ...(n === 1 && p.modo === 'livres' ? { fixosPegos: true } : {}) })
    }
    pegos = model.nodes.filter((x) => x.alloc && !x.start)
    if (n === 1) {
      inicio = pegos.map((x) => ({ id: x.id, ...(x.attribute ? { attr: x.attr } : {}) }))
      motorEm = chave(inicio)
      vistos.add(motorEm)
      best = melhorTodas = { arvore: inicio, med: a0 }
      // modo livres: a árvore de partida fica; zero: só os nós de conjunto de arma ficam (o PoB conta à parte)
      raiz = p.modo === 'livres' ? pegos.map((x) => x.id) : pegos.filter((x) => x.ws).map((x) => x.id)
      fixosNo = pegos.filter((x) => raiz.includes(x.id))
      // zero: pontos = livres + os nós que o solver pode mexer (pegos hoje que gastam ponto)
      budget = p.modo === 'livres' ? p.livres : p.livres + pegos.filter((x) => !x.ws && !x.free).length
      res.budget = budget
      res.soltos = pegos.filter((x) => x.solto).length
      soltosOk = pegos.filter((x) => x.solto).map((x) => x.id)
      // o modelo inteiro da árvore de agora também serve para a 1ª rodada local
      if (global) modeloGuardado = model
    }
    if (cancelled?.()) { res.cancelled = true; break }
    onProgress?.({ fase: 'o solver monta a árvore', rodada: n, rodadas: total })
    let r: Awaited<ReturnType<typeof resolver>>
    try {
      r = await resolver(model, { modo: p.modo, budget, metas: p.metas, lock: p.lock, raiz: p.modo === 'livres' ? raiz : undefined, maxSaem: K }, solve, p.tempoExato ?? 15)
    } catch (e) {
      // o solver não deu árvore nesta rodada (passou do tempo, sem solução...): a rodada fica com o erro e o laço
      // segue como numa rodada que não melhorou; a melhor árvore até aqui continua valendo
      const erro = limpo((e as Error).message)
      res.rodadas.push({ n, metodo: 'camadas', estimada: 0, mudou: 0, erro, segundos: (Date.now() - t0) / 1000, ...(K !== undefined ? { maxSaem: K } : {}), ...(global ? { global: true } : {}) })
      if (erro.startsWith(PASSOU)) res.passouTempo = (res.passouTempo ?? 0) + 1
      if (cancelled?.()) { res.cancelled = true; break }
      if (global) { K = K0; continue }
      if (K === undefined || K <= 2) break
      K = Math.max(2, Math.floor(K / 2))
      continue
    }
    if (n === 1) res.semValor = r.montado.semValor
    const atual = new Map(pegos.map((x) => [x.id, x]))
    const arvore: Escolha[] = [...fixosNo.map((x) => ({ id: x.id, ...(x.attribute ? { attr: x.attr } : {}) })), ...r.escolha.filter((e) => !raiz.includes(e.id))]
    const mudou = arvore.filter((e) => !atual.has(e.id)).length + pegos.filter((x) => !arvore.some((e) => e.id === x.id)).length
    const rd: SolverRodada = { n, metodo: r.metodo, estimada: r.ganho ?? r.valor, mudou, segundos: 0, ...(K !== undefined ? { maxSaem: K } : {}), ...(global ? { global: true } : {}) }
    res.rodadas.push(rd)
    const k = chave(arvore)
    let ok = false
    if (vistos.has(k)) {
      // a mesma árvore: com menos mudanças o modelo não acharia outra melhor
      rd.erro = 'o modelo não acha mais nada melhor por perto'
      rd.segundos = (Date.now() - t0) / 1000
      if (!global) break
    } else {
      vistos.add(k)
      onProgress?.({ fase: 'o PoB mede a árvore nova', rodada: n, rodadas: total })
      try {
        await ir(arvore)
        const m = await medir()
        rd.real = m.nota
        rd.falta = m.falta
        if (m.used > a0.used + p.livres) throw new Error(`passou dos pontos (${m.used})`)
        if (melhor(m, melhorTodas.med)) { melhorTodas = { arvore, med: m }; rd.melhorou = true }
        // a global não vira base das locais (longe da árvore de agora a soma erra); as locais seguem da melhor local
        if (!global && melhor(m, best.med)) { best = { arvore, med: m }; ok = true }
      } catch (e) {
        rd.erro = limpo((e as Error).message)
      }
    }
    rd.segundos = (Date.now() - t0) / 1000
    if (global) { K = K0; continue }
    if (!ok) {
      if (K === undefined || K <= 2) break
      K = Math.max(2, Math.floor(K / 2))
    }
  }
  best = melhorTodas
  // o motor fica com a melhor árvore
  await ir(best.arvore)
  // requisito de atributo: o modelo só escolhe o atributo dos nós que entram; os que ficam podem trocar de escolha
  // (de graça). Troca enquanto diminui a falta (ou, sem falta, sobe a nota), medido pelo PoB.
  if (p.metas.req && !res.cancelled) {
    onProgress?.({ fase: 'fechando o requisito de atributo', rodada: total, rodadas: total })
    const a = await trocarAtributos((c, q) => req(c, q), { ...base, metas: p.metas, ...(p.lock?.length ? { lock: p.lock } : {}) }, cancelled)
    if (a.passos.length) {
      const novo = new Map(a.passos.map((x) => [x.id, x.attr]))
      best = { arvore: best.arvore.map((e) => (novo.has(e.id) ? { ...e, attr: novo.get(e.id) } : e)), med: best.med }
      motorEm = chave(best.arvore)
      const m = await medir()
      if (melhor(m, best.med)) best = { ...best, med: m }
      else { best = melhorTodas; await ir(best.arvore) }
    }
  }
  res.depois = await medir()
  res.arvore = best.arvore
  const ini = new Map(inicio.map((e) => [e.id, e]))
  const fim = new Map(best.arvore.map((e) => [e.id, e]))
  res.entrou = best.arvore.filter((e) => !ini.has(e.id))
  res.saiu = inicio.filter((e) => !fim.has(e.id)).map((e) => e.id)
  res.trocouAttr = best.arvore.filter((e) => ini.has(e.id) && e.attr !== undefined && ini.get(e.id)!.attr !== e.attr)
  res.melhorou = melhor(best.med, a0)
  return res
}
