// 0.1.80 (Leandro 17/12/2026, "implemente"): seguir o guia com melhorias em paralelo. Três referências lado a lado:
//   1. Você agora: a build do app (o personagem importado).
//   2. O guia: a etapa do guia que cabe no nível do personagem (o alvo "seguro").
//   3. A melhor variação: o guia com trocas que a pessoa pode fazer (itens que ela TEM equipados, trocas de nós da
//      árvore com os mesmos pontos, pontos que o guia ainda não usa no nível dela e os suportes da habilidade principal).
//      Uma troca só entra se, medida no PoB, sobe a nota sobre o guia e não piora o resto: as metas tiradas do guia
//      (vida, mana e escudo dele, resistência no limite onde ele está no limite, 100% do dano e 100% do tempo de
//      sobrevivência, padrão da E4) continuam batidas.
// Nenhum número novo: tudo vem do PoB (tree_measure, compare). Aqui ficam só a ordem das trocas e as contas de leitura.
import { metasDe } from './treeSolver'
import type { TreeMetas } from './montar'
import type { Medida } from './treeSolver'
import { runTreeAuto, type Req as TreeReq, type TreeAutoPasso } from './treeAuto'
import { runAuto, type Req as AutoReq } from './itemAuto'
import { pctTxt } from './nota'

export type Track = { group: number; active: number }
export type Pesos = { dano: number; defesa: number }

export type MelhoriaTipo = 'item' | 'arvore' | 'pontos' | 'suportes'
/** Uma troca que supera o guia sem piorar o resto (medida no PoB, na ordem em que entrou na variação). */
export interface Melhoria {
  id: string
  tipo: MelhoriaTipo
  titulo: string
  detalhe: string[]
  /** quanto a nota subiu com esta troca, em pontos de % sobre o guia */
  nota: number
  /** variação do dano e da defesa da nota com esta troca (em % sobre o guia) */
  dano?: number
  defesa?: number
}

/** Um passo do guia que a pessoa ainda não fez (medido na build dela). */
export interface PassoGuia {
  id: string
  tipo: 'item' | 'arvore' | 'suportes' | 'habilidade'
  titulo: string
  detalhe: string[]
  /** metas do alvo (guia) batidas antes e depois do passo */
  metasAntes: number
  metasDepois: number
  metasTotal: number
  /** nota do passo sobre a build de agora (em %) */
  nota?: number
  /** quanto a falta das metas cai (soma das faltas em fração do alvo; maior = aproxima mais) */
  aproxima: number
  erro?: string
}

/** A lista "próximos passos": os do guia e as melhorias, cada um com o quanto aproxima do alvo. */
export interface ProximoPasso {
  origem: 'guia' | 'melhoria'
  id: string
  titulo: string
  detalhe: string[]
  /** uma linha: quanto aproxima do alvo ou quanto supera o guia */
  quanto: string
  /** para ordenar: primeiro o que mais tapa as metas do alvo, depois a maior nota */
  ordem: number
}

export interface Coluna {
  nivel?: number
  /** dano da principal desta build (CombinedDPS) */
  dano?: number
  skill?: string
  /** dano por segundo de cada habilidade desta build, pelo nome (para comparar a mesma habilidade nas três colunas) */
  danos?: Record<string, number>
  vida?: number
  escudo?: number
  mana?: number
  tempo?: number
  golpes?: number
  res: Partial<Record<'Fire' | 'Cold' | 'Lightning' | 'Chaos', number>>
}

export type ParaleloFase = 'parado' | 'montando o guia' | 'procurando melhorias' | 'medindo os passos do guia' | 'pronto' | 'erro'
export interface ParaleloEstado {
  fase: ParaleloFase
  erro?: string
  /** guia seguido: nome, etapa usada e nível */
  guia?: { nome: string; etapa: string; nivel: number; etapaAuto: boolean; avisos: string[] }
  /** nível do personagem usado para escolher a etapa (sem personagem = o da etapa) */
  nivelPersonagem?: number
  temPersonagem: boolean
  colunas?: { voce?: Coluna; guia?: Coluna; variacao?: Coluna }
  /** habilidade comparada nas três colunas (a escolhida, ou a principal da lateral) */
  skill?: string
  /** escolhida pela pessoa no seletor; vazio = segue a principal da lateral */
  skillEscolhida?: string
  /** habilidades que aparecem na build da pessoa ou no guia */
  skills?: string[]
  /** a habilidade comparada não existe no guia */
  avisoSkill?: string
  melhorias: Melhoria[]
  /** por que cada parte da procura parou (texto do app) */
  motivos: string[]
  passosGuia: PassoGuia[]
  proximos: ProximoPasso[]
  /** metas tiradas do guia (o alvo) */
  metas?: TreeMetas
  /** quando terminou a última procura */
  em?: string
  ms?: number
}

/** Notas do Ctrl+C contra o guia e contra a variação. */
export interface NotaParalelo {
  slot?: string
  nota?: number
  dano?: number
  defesa?: number
  /** o que a troca quebra nessa build (fase 7) */
  quebra?: string
}
export interface ParaleloItem {
  guia?: NotaParalelo
  variacao?: NotaParalelo
  /** a variação é igual ao guia (nenhuma melhoria achada): a nota vs variação = vs guia */
  variacaoIgual: boolean
  /** uma linha quando as duas discordam */
  porque?: string
}

const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])
const fin = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
/** variação de nota abaixo disso não conta como melhoria (ruído de arredondamento do PoB) */
export const LIMIAR_NOTA = 0.5
const EPS = 1e-9

/** a troca supera o que já está (nota sobe pelo limiar) sem piorar o resto (falta das metas não sobe) */
export function supera(antes: { nota?: number; falta?: number }, depois: { nota?: number; falta?: number }): boolean {
  const fa = antes.falta ?? 0, fd = depois.falta ?? 0
  if (fd > fa + EPS) return false
  const na = antes.nota ?? 0, nd = fin(depois.nota)
  return nd !== undefined && nd - na >= LIMIAR_NOTA
}

/** quantas metas estão batidas numa medida (mesma regra da falta do motor, uma por uma) */
export function metasBatidas(metas: TreeMetas, m: Medida | Record<string, number | undefined>): { batidas: number; total: number } {
  const lista = metasDe(metas, m as Medida)
  const batidas = lista.filter((x) => { const g = x.g(m as Medida); return g === undefined || g >= -1e-6 }).length
  return { batidas, total: lista.length }
}

export interface VariacaoReq {
  (cmd: 'tree_measure', p: { tracks: Track[]; pesos: Pesos; metas: TreeMetas; ref?: Record<string, number | undefined> }): Promise<Medida>
  (cmd: 'export_xml', p: Record<string, never>): Promise<{ xml: string }>
  (cmd: 'load_xml', p: { xml: string }): Promise<unknown>
  (cmd: 'equip', p: { raw: string; slot: string }): Promise<unknown>
  (cmd: 'equipped', p: Record<string, never>): Promise<{ slot: string; item?: { name?: string; rarity?: string }; raw?: string }[]>
  (cmd: 'tree_state', p: Record<string, never>): Promise<{ points: { used: number; levelMax: number } }>
  (cmd: 'gem_groups', p: Record<string, never>): Promise<{ groups: { index: number; source?: string; gems: { id?: string; name?: string; support: boolean; enabled: boolean }[] }[] }>
}

export interface VariacaoParams {
  tracks: Track[]
  pesos: Pesos
  metas: TreeMetas
  /** itens que a pessoa TEM equipados (do personagem): cada um é testado no lugar do item do guia */
  meusItens: { slot: string; raw: string; name: string }[]
  /** trocas de nós da árvore com os mesmos pontos */
  maxTrocas: number
  /** suportes da habilidade principal do guia: refazer com o mesmo número de encaixes */
  suportes: boolean
  /** nomes em português (o app passa; sem par = o nome do PoB) */
  nomeSlot?: (s: string) => string
  nomeNo?: (id: number, en?: string) => string
  nomeGema?: (en: string) => string
}

export interface VariacaoResult {
  melhorias: Melhoria[]
  motivos: string[]
  /** a build da variação (o guia com as melhorias) */
  xml: string
  guia: Medida
  depois: Medida
  cancelado?: boolean
}

type Req = VariacaoReq & TreeReq & AutoReq

/**
 * A variação: parte do guia (já carregado no motor) e testa as trocas uma parte por vez. Cada parte que não supera o
 * que já está volta atrás (o XML de antes). As melhorias saem na ordem em que entraram.
 */
export async function runVariacao(req: Req, p: VariacaoParams, onFase?: (f: string) => void, cancelado?: () => boolean): Promise<VariacaoResult> {
  const slotPt = p.nomeSlot ?? ((s: string) => s)
  const noPt = p.nomeNo ?? ((id: number, en?: string) => en ?? String(id))
  const gemaPt = p.nomeGema ?? ((x: string) => x)
  // a falta das metas inclui o requisito de atributo: troca que deixa gema sem requisito não supera (a gema cai de nível)
  const metasReq = { ...p.metas, req: true }
  const base = await req('tree_measure', { tracks: p.tracks, pesos: p.pesos, metas: metasReq })
  const ref = { Foco: base.Foco, Defesa: base.Defesa }
  const medir = () => req('tree_measure', { tracks: p.tracks, pesos: p.pesos, metas: metasReq, ref })
  let cur = await medir()
  const guia = cur
  const melhorias: Melhoria[] = []
  const motivos: string[] = []
  const pct = (m: Medida, k: 'Foco' | 'Defesa') => { const a = fin(cur[k]), b = fin(m[k]); return a && b !== undefined ? ((b - a) / a) * 100 : undefined }
  const parar = () => !!cancelado?.()

  // 1) itens que a pessoa tem: cada um no lugar do item do guia
  if (p.meusItens.length && !parar()) {
    onFase?.('testando os seus itens no lugar dos do guia')
    const doGuia = new Map((await req('equipped', {})).map((e) => [e.slot, e]))
    let testados = 0
    for (const it of p.meusItens) {
      if (parar()) break
      const g = doGuia.get(it.slot)
      if (g?.raw && g.raw === it.raw) continue
      const snap = (await req('export_xml', {})).xml
      try {
        await req('equip', { raw: it.raw, slot: it.slot })
      } catch { continue }
      testados++
      const m = await medir()
      if (supera(cur, m)) {
        melhorias.push({
          id: `item:${it.slot}`, tipo: 'item', titulo: `${slotPt(it.slot)}: o seu ${it.name} em vez do item do guia`,
          detalhe: [g?.item?.name ? `o guia usa ${g.item.name}` : 'o guia não tem item nesse lugar'],
          nota: (m.nota ?? 0) - (cur.nota ?? 0), dano: pct(m, 'Foco'), defesa: pct(m, 'Defesa')
        })
        cur = m
      } else await req('load_xml', { xml: snap })
    }
    motivos.push(`Itens: ${testados} dos seus itens testados no lugar dos do guia; ${melhorias.filter((x) => x.tipo === 'item').length} superam.`)
  } else motivos.push('Itens: sem personagem carregado, não há itens seus para testar.')

  // 2) árvore: pontos que o guia ainda não usa no nível do personagem, depois trocas de nós com os mesmos pontos
  if (!parar()) {
    const st = await req('tree_state', {})
    const livres = Math.max(0, (st.points.levelMax ?? 0) - (st.points.used ?? 0))
    if (livres > 0 || p.maxTrocas > 0) {
      onFase?.('procurando trocas de nós na árvore')
      const snap = (await req('export_xml', {})).xml
      // requisito de atributo das gemas conta como meta na árvore (no jogo a gema cai de nível quando falta)
      const r = await runTreeAuto(req, { budget: livres, maxDist: 3, varredura: true, tracks: p.tracks, pesos: p.pesos, metas: metasReq, ascBudget: 0, maxSwaps: p.maxTrocas, lock: [] }, undefined, cancelado)
      const m = await medir()
      const passos = r.passos.filter((x) => x.tipo !== 'ascensao')
      if (passos.length && supera(cur, m)) {
        const dano = pct(m, 'Foco'), defesa = pct(m, 'Defesa')
        const pontos = passos.filter((x) => x.tipo === 'arvore')
        const trocas = passos.filter((x) => x.tipo === 'troca' || x.tipo === 'atributo')
        const nome = (x: TreeAutoPasso) => noPt(x.id, x.name)
        const parte = (m.nota ?? 0) - (cur.nota ?? 0)
        // a nota de cada parte: a soma das notas dos passos dela, na mesma proporção do ganho medido no fim
        const soma = passos.reduce((s, x) => s + Math.max(0, x.nota ?? 0), 0)
        const fatia = (xs: TreeAutoPasso[]) => (soma > 0 ? (parte * xs.reduce((s, x) => s + Math.max(0, x.nota ?? 0), 0)) / soma : parte / 2)
        if (pontos.length) melhorias.push({
          id: 'pontos', tipo: 'pontos', titulo: `Árvore: ${pontos.reduce((s, x) => s + x.cost, 0)} ponto(s) que o guia ainda não usa no seu nível`,
          detalhe: pontos.map(nome), nota: trocas.length ? fatia(pontos) : parte, dano: trocas.length ? undefined : dano, defesa: trocas.length ? undefined : defesa
        })
        if (trocas.length) melhorias.push({
          id: 'trocas', tipo: 'arvore', titulo: `Árvore: ${trocas.length} troca(s) de nó com os mesmos pontos`,
          detalhe: trocas.map((x) => x.tipo === 'atributo' ? `trocar a escolha do nó de atributo ${nome(x)}` : `${x.remove !== undefined ? `tirar ${noPt(x.remove)} → ` : ''}pegar ${nome(x)}`), nota: pontos.length ? fatia(trocas) : parte,
          dano: pontos.length ? undefined : dano, defesa: pontos.length ? undefined : defesa
        })
        cur = m
      } else {
        await req('load_xml', { xml: snap })
        motivos.push(`Árvore: ${passos.length ? 'as trocas achadas não superam o guia sem piorar o resto' : r.motivoTrocas ?? r.motivo}.`)
      }
    } else motivos.push('Árvore: o guia já usa todos os pontos do nível e as trocas estão desligadas.')
  }

  // 3) suportes da habilidade principal do guia, com o mesmo número de encaixes
  const X = p.tracks[0]
  if (p.suportes && X && !parar()) {
    const gg = (await req('gem_groups', {})).groups.find((g) => g.index === X.group)
    const antes = (gg?.gems ?? []).filter((x) => x.support && x.enabled)
    if (gg && !gg.source && antes.length) {
      onFase?.('testando os suportes da habilidade principal')
      const snap = (await req('export_xml', {})).xml
      // regra global: suporte do guia que o PoB mede como 0 (efeito sem cálculo, ou que depende de uma caixa da
      // Configuração) é "sem dado", não inútil: a variação não tira
      const zero = arr((await req('support_zero', { tracks: p.tracks })).zero)
      const r = await runAuto(req, { tracks: p.tracks, pesos: p.pesos, metas: { ...p.metas, req: true }, supports: { slots: antes.length, keep: false, keepIds: zero.map((z) => z.id), linhagem: false, subirTier: true, soComDado: true } }, undefined, cancelado)
      const m = await medir()
      const depois = ((await req('gem_groups', {})).groups.find((g) => g.index === X.group)?.gems ?? []).filter((x) => x.support && x.enabled)
      const nomes = (xs: { name?: string; id?: string }[]) => xs.map((x) => x.name ?? x.id ?? '?')
      const sai = nomes(antes).filter((n) => !nomes(depois).includes(n))
      const entra = nomes(depois).filter((n) => !nomes(antes).includes(n))
      if ((sai.length || entra.length) && supera(cur, m)) {
        melhorias.push({
          id: 'suportes', tipo: 'suportes', titulo: `Suportes: trocar ${sai.map(gemaPt).join(', ') || 'nenhum'} por ${entra.map(gemaPt).join(', ') || 'nenhum'}`,
          detalhe: [`mesmo número de encaixes (${antes.length})`, 'só suportes que o PoB calcula por inteiro', ...(zero.length ? [`ficam ${zero.map((z) => gemaPt(z.name)).join(', ')} (o PoB mede 0: sem dado, não inútil)`] : []), ...(r.suportes?.motivo ? [`procura: ${r.suportes.motivo}`] : [])],
          nota: (m.nota ?? 0) - (cur.nota ?? 0), dano: pct(m, 'Foco'), defesa: pct(m, 'Defesa')
        })
        cur = m
      } else {
        await req('load_xml', { xml: snap })
        motivos.push(sai.length || entra.length ? 'Suportes: a troca achada não supera o guia sem piorar o resto.' : 'Suportes: os do guia já são os melhores achados com esses encaixes.')
      }
    } else motivos.push('Suportes: a habilidade principal do guia vem de item ou não tem suporte.')
  }
  const xml = (await req('export_xml', {})).xml
  return { melhorias, motivos, xml, guia, depois: cur, cancelado: parar() || undefined }
}

export interface PassosReq {
  (cmd: 'tree_measure', p: { tracks: Track[]; pesos: Pesos; metas: TreeMetas; ref?: Record<string, number | undefined> }): Promise<Medida>
  (cmd: 'export_xml', p: Record<string, never>): Promise<{ xml: string }>
  (cmd: 'load_xml', p: { xml: string }): Promise<unknown>
  (cmd: 'equip', p: { raw: string; slot: string }): Promise<unknown>
  (cmd: 'tree_set', p: { nodes: { id: number; attr?: number }[] }): Promise<unknown>
  (cmd: 'support_set', p: { group: number; supports: { id: string; level?: number }[] }): Promise<unknown>
  (cmd: 'gem_group_set', p: { gems: { id: string; level: number; quality: number }[] }): Promise<unknown>
}

/** O que o guia tem e a build da pessoa não (lido dos dois motores pelo app). */
export interface DiferencasGuia {
  itens: { slot: string; raw: string; name: string; meu?: string }[]
  /** a árvore do guia (nós normais, sem o início e sem a ascensão), quando ela é diferente da sua */
  arvore?: { nodes: { id: number; attr?: number }[]; entram: number; saem: number }
  /** suportes do guia para uma habilidade que você também tem */
  suportes: { group: number; skill: string; ids: { id: string; level?: number }[]; nomes: string[] }[]
  /** habilidades do guia que você não tem (grupo inteiro) */
  habilidades: { skill: string; gems: { id: string; level: number; quality: number }[] }[]
}

/**
 * Passos do guia medidos na build da pessoa (já carregada no motor): cada um sozinho, a partir da build dela. Diz
 * quantas metas do alvo ficam batidas e quanto a falta cai.
 */
export async function runPassosGuia(req: PassosReq, p: { tracks: Track[]; pesos: Pesos; metas: TreeMetas; dif: DiferencasGuia; slotPt?: (s: string) => string; gemaPt?: (x: string) => string }, cancelado?: () => boolean): Promise<PassoGuia[]> {
  const slotPt = p.slotPt ?? ((s: string) => s), gemaPt = p.gemaPt ?? ((x: string) => x)
  // como na variação: passo que deixa gema ou item sem o atributo pedido não aproxima (não dá para usar)
  const metasReq = { ...p.metas, req: true }
  const base = await req('tree_measure', { tracks: p.tracks, pesos: p.pesos, metas: metasReq })
  const ref = { Foco: base.Foco, Defesa: base.Defesa }
  const b0 = metasBatidas(p.metas, base)
  const xml0 = (await req('export_xml', {})).xml
  const out: PassoGuia[] = []
  const medir = async (id: string, tipo: PassoGuia['tipo'], titulo: string, detalhe: string[], fazer: () => Promise<unknown>) => {
    if (cancelado?.()) return
    try {
      await fazer()
      const m = await req('tree_measure', { tracks: p.tracks, pesos: p.pesos, metas: metasReq, ref })
      const b = metasBatidas(p.metas, m)
      out.push({ id, tipo, titulo, detalhe, metasAntes: b0.batidas, metasDepois: b.batidas, metasTotal: b0.total, nota: fin(m.nota), aproxima: (base.falta ?? 0) - (m.falta ?? 0) })
    } catch (err) {
      out.push({ id, tipo, titulo, detalhe, metasAntes: b0.batidas, metasDepois: b0.batidas, metasTotal: b0.total, aproxima: 0, erro: limpo((err as Error).message) })
    } finally { await req('load_xml', { xml: xml0 }) }
  }
  for (const it of p.dif.itens) await medir(`guia-item:${it.slot}`, 'item', `${slotPt(it.slot)}: ${it.name.replace(/^Item do guia, /, '')} (do guia)`, [it.meu ? `no lugar do seu ${it.meu}` : 'você não tem item nesse lugar'], () => req('equip', { raw: it.raw, slot: it.slot }))
  if (p.dif.arvore) {
    const a = p.dif.arvore
    await medir('guia-arvore', 'arvore', 'Árvore do guia desta etapa', [`${a.entram} nó(s) entram e ${a.saem} saem (respec)`], () => req('tree_set', { nodes: a.nodes }))
  }
  for (const s of p.dif.suportes) await medir(`guia-sup:${s.skill}`, 'suportes', `Suportes do guia em ${gemaPt(s.skill)}`, [s.nomes.map(gemaPt).join(', ')], () => req('support_set', { group: s.group, supports: s.ids }))
  for (const h of p.dif.habilidades) await medir(`guia-hab:${h.skill}`, 'habilidade', `Habilidade do guia: ${gemaPt(h.skill)}`, ['você ainda não usa'], () => req('gem_group_set', { gems: h.gems }))
  return out
}

const limpo = (msg: string): string => (msg.split('\n')[0] ?? msg).replace(/^.*?\.lua:\d+: /, '')

/** junta os passos do guia e as melhorias numa lista só, cada um com o quanto aproxima do alvo */
export function juntarProximos(passos: PassoGuia[], melhorias: Melhoria[]): ProximoPasso[] {
  const out: ProximoPasso[] = []
  for (const s of passos) {
    if (s.erro) continue
    // passo que não aproxima (nem metas, nem nota) fica de fora: seguir o guia ali não ajuda agora
    if (s.aproxima <= EPS && (s.nota ?? 0) < LIMIAR_NOTA) continue
    const metas = s.metasTotal ? `metas do alvo ${s.metasAntes}/${s.metasTotal} → ${s.metasDepois}/${s.metasTotal}` : ''
    const nota = s.nota !== undefined ? `nota ${pctTxt(s.nota)} sobre você agora` : 'nota sem dado'
    out.push({ origem: 'guia', id: s.id, titulo: s.titulo, detalhe: s.detalhe, quanto: [metas, nota].filter(Boolean).join(' · '), ordem: s.aproxima * 100 + (s.nota ?? 0) })
  }
  for (const m of melhorias) {
    out.push({ origem: 'melhoria', id: m.id, titulo: m.titulo, detalhe: m.detalhe, quanto: `supera o guia: nota ${pctTxt(m.nota)}, metas do alvo mantidas`, ordem: m.nota })
  }
  return out.sort((a, b) => b.ordem - a.ordem)
}

/** linhas do selo do Ctrl+C: nota contra o guia e contra a variação; uma linha de porquê quando discordam */
export function linhasParalelo(r: ParaleloItem, slotPt: (s: string) => string = (s) => s): string[] {
  const n = (x?: NotaParalelo) => (x && x.nota !== undefined ? `nota ${pctTxt(x.nota)}${x.slot ? ` (${slotPt(x.slot)})` : ''}` : 'sem dado')
  const out = [`contra o guia: ${n(r.guia)}`]
  out.push(r.variacaoIgual ? 'contra a variação: igual ao guia (nenhuma melhoria achada)' : `contra a variação: ${n(r.variacao)}`)
  if (r.porque) out.push(r.porque)
  return out
}

/** discordam = uma ganha (pelo limiar) e a outra não ganha nada (nota 0 ou menor), ou uma perde e a outra não perde */
function discordam(a: number, b: number): boolean {
  const L = LIMIAR_NOTA
  return (a >= L && b <= 0) || (b >= L && a <= 0) || (a <= -L && b >= 0) || (b <= -L && a >= 0)
}
/** quando as duas notas discordam: uma linha com o dano e a defesa de cada uma (números do PoB) */
export function porqueDiscordam(guia?: NotaParalelo, variacao?: NotaParalelo, melhorias: Melhoria[] = []): string | undefined {
  if (!guia || !variacao || guia.nota === undefined || variacao.nota === undefined) return undefined
  if (!discordam(guia.nota, variacao.nota)) return undefined
  const partes = (x: NotaParalelo) => [x.dano !== undefined ? `dano ${pctTxt(x.dano)}` : '', x.defesa !== undefined ? `defesa ${pctTxt(x.defesa)}` : ''].filter(Boolean).join(', ') || 'sem dado'
  const qual = melhorias.find((m) => m.tipo === 'item' && (m.id === `item:${variacao.slot}` || m.id === `item:${guia.slot}`))
  const motivo = qual ? `a variação já usa o seu item nesse lugar (${qual.titulo.split(': ').slice(1).join(': ')})` : `a variação tem ${melhorias.length} troca(s) sobre o guia`
  return `Discordam porque ${motivo}: com o guia ${partes(guia)}; com a variação ${partes(variacao)}.`
}

/** colunas da tabela "lado a lado" a partir do resumo do PoB de cada build */
export function colunaDe(s: { level?: number; stats?: Record<string, unknown>; mainSkill?: { name?: string } } | undefined, danos?: Map<string, number>): Coluna | undefined {
  if (!s) return undefined
  const st = (s.stats ?? {}) as Record<string, unknown>
  return {
    nivel: s.level, dano: fin(st.CombinedDPS), skill: s.mainSkill?.name, danos: danos ? Object.fromEntries(danos) : undefined, vida: fin(st.Life), escudo: fin(st.EnergyShield), mana: fin(st.Mana),
    tempo: fin(st.EHPSurvivalTime), golpes: fin(st.TotalNumberOfHits),
    res: { Fire: fin(st.FireResist), Cold: fin(st.ColdResist), Lightning: fin(st.LightningResist), Chaos: fin(st.ChaosResist) }
  }
}

type Eq = { slot: string; item?: { name?: string }; raw?: string }[]
type Arv = { nodes: { id: number; alloc: boolean; ascendancy?: boolean; type?: string; attr?: number }[] }
type Gg = { groups: { index: number; enabled?: boolean; source?: string; gems: { id?: string; name?: string; level?: number; quality?: number; support: boolean; enabled: boolean }[] }[] }

/**
 * O que o guia tem e a build da pessoa não: itens diferentes por lugar, a árvore (só com a mesma classe), os suportes
 * de cada habilidade que as duas usam e as habilidades do guia que a pessoa não usa. Só lê; nada é medido aqui.
 */
export function diferencasGuia(g: { eq: Eq; arvore?: Arv; gemas: Gg }, eu: { eq: Eq; arvore?: Arv; gemas: Gg }, mesmaClasse: boolean): DiferencasGuia {
  const meus = new Map(eu.eq.map((e) => [e.slot, e]))
  const itens: DiferencasGuia['itens'] = []
  for (const e of g.eq) {
    if (!e.raw) continue
    const m = meus.get(e.slot)
    if (m?.raw === e.raw) continue
    itens.push({ slot: e.slot, raw: e.raw, name: e.item?.name ?? e.slot, meu: m?.item?.name })
  }
  let arvore: DiferencasGuia['arvore']
  if (mesmaClasse && g.arvore && eu.arvore) {
    const normal = (a: Arv) => a.nodes.filter((n) => n.alloc && !n.ascendancy && n.type !== 'ClassStart' && n.type !== 'AscendClassStart')
    const gn = normal(g.arvore), en = new Map(normal(eu.arvore).map((n) => [n.id, n]))
    const gs = new Set(gn.map((n) => n.id))
    const entram = gn.filter((n) => !en.has(n.id) || (n.attr !== undefined && en.get(n.id)!.attr !== n.attr)).length
    const saem = [...en.keys()].filter((id) => !gs.has(id)).length
    if (entram || saem) arvore = { nodes: gn.map((n) => ({ id: n.id, ...(n.attr ? { attr: n.attr } : {}) })), entram, saem }
  }
  const ativa = (x: Gg['groups'][number]) => x.gems.find((y) => !y.support && y.enabled && y.name)
  const meusGrupos = eu.gemas.groups.filter((x) => x.enabled !== false)
  const suportes: DiferencasGuia['suportes'] = []
  const habilidades: DiferencasGuia['habilidades'] = []
  for (const gr of g.gemas.groups) {
    if (gr.enabled === false || gr.source) continue
    const a = ativa(gr)
    if (!a?.name) continue
    const sup = gr.gems.filter((y) => y.support && y.enabled && y.id)
    const meu = meusGrupos.find((x) => ativa(x)?.name === a.name)
    if (meu) {
      if (meu.source) continue
      const meusSup = new Set(meu.gems.filter((y) => y.support && y.enabled && y.id).map((y) => y.id))
      if (sup.length && (sup.length !== meusSup.size || sup.some((y) => !meusSup.has(y.id)))) {
        suportes.push({ group: meu.index, skill: a.name, ids: sup.map((y) => ({ id: y.id!, level: y.level })), nomes: sup.map((y) => y.name ?? y.id!) })
      }
    } else if (a.id) {
      habilidades.push({ skill: a.name, gems: gr.gems.filter((y) => y.enabled && y.id).map((y) => ({ id: y.id!, level: y.level ?? 1, quality: Math.min(20, y.quality ?? 0) })) })
    }
  }
  return { itens, arvore, suportes, habilidades }
}
