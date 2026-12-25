// Fase 8 (24/12/2026): histórico de builds. Cada importação guarda uma foto (itens, joias, gemas, árvore e os números do
// PoB daquele momento). Aqui ficam os tipos e as contas puras: ler o item do PoB, comparar duas fotos e saber se dois
// números foram medidos do mesmo jeito. Nada é estimado: o que a foto não tem aparece como "sem dado".
import type { BuildSummary, EquippedSlot, SkillList, Stats } from './engine'
import type { GemGroups, TreeState } from './montar'

export type FotoTipo = 'importacao' | 'manual' | 'alvo'

/** com que contas os números foram medidos; fotos com contas diferentes não se comparam direto */
export interface FotoContexto {
  pob?: string
  alvo?: string
  penalidade?: number
  comoNoJogo: boolean
  danoNoAlvo: boolean
  /** chaves da 0.1.91; ausentes em foto medida antes delas */
  potencial?: boolean
  buildInteira?: boolean
  inimigoAndando?: boolean
  rajada?: number
  honesta: boolean
  ligarSozinho: boolean
}
export interface FotoMedida {
  stats: Stats
  skill?: string
  /** dano por segundo de cada habilidade ligada da build */
  habilidades: { nome: string; dps?: number }[]
  contexto: FotoContexto
}
export interface FotoItem { slot: string; nome: string; base?: string; raridade?: string; linhas: string[]; /** texto do PoB sem o id único: igual = mesmo item */ chave: string }
export interface FotoGema { nome: string; nivel?: number; qualidade?: number }
export interface FotoGrupo { ativas: FotoGema[]; suportes: FotoGema[] }
export interface FotoNo { id: number; nome: string; tipo: string; stats: string[]; atributo?: boolean; ascensao?: boolean; conjunto?: number }
export interface FotoConteudo { itens: FotoItem[]; grupos: FotoGrupo[]; nos: FotoNo[] }

/** linha da lista (sem itens, gemas e nós) */
export interface FotoResumo {
  id: number
  personagem: string
  tipo: FotoTipo
  /** quando foi importada; `vista` = última importação igual a esta */
  criada: string
  vista: string
  origem: string
  classe?: string
  ascensao?: string
  nivel?: number
  nota: string
  medida: FotoMedida
  /** os números foram medidos de novo depois da importação */
  remedida: boolean
}
export interface FotoPersonagem { chave: string; nome: string }
export interface HistoricoLista { personagens: FotoPersonagem[]; fotos: FotoResumo[]; atual?: string; contextoAgora?: FotoContexto; aviso?: string }

export interface DiffItem { slot: string; tipo: 'entrou' | 'saiu' | 'trocou' | 'mudou'; de?: string; para?: string; mais: string[]; menos: string[] }
export interface DiffGrupo { nome: string; tipo: 'entrou' | 'saiu' | 'mudou'; mudancas: string[] }
export interface DiffNo { nome: string; tipo: string; stats: string[]; vezes: number }
export interface DiffFotos { itens: DiffItem[]; gemas: DiffGrupo[]; nosMais: DiffNo[]; nosMenos: DiffNo[]; pontosMais: number; pontosMenos: number }

const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])

/** Item no texto do PoB (BuildRaw): nome, base e as linhas de efeito, sem as marcações internas ({crafted}, {range:…}). */
export function lerItemPob(slot: string, raw: string, info?: { name?: string; baseName?: string; rarity?: string }): FotoItem {
  const l = raw.replace(/\r/g, '').split('\n').map((x) => x.trim()).filter(Boolean)
  const raridade = info?.rarity ?? l[0]?.match(/^Rarity: (.+)$/)?.[1]
  const escolhidas = new Set(l.flatMap((x) => x.match(/^Selected (?:Alt )?Variant(?: \w+)?: (\d+)$/)?.[1] ?? []))
  const ini = l.findIndex((x) => /^Implicits: \d+$/.test(x))
  const linhas = l.slice(ini < 0 ? l.length : ini + 1)
    .filter((x) => { const v = x.match(/\{variant:([\d,]+)\}/)?.[1]; return !v || !escolhidas.size || v.split(',').some((n) => escolhidas.has(n)) })
    .map((x) => x.replace(/\{[^}]*\}/g, '').trim()).filter(Boolean)
  const q = l.find((x) => /^Quality: [1-9]/.test(x))
  if (q) linhas.unshift(q)
  const raro = /^(RARE|UNIQUE|RELIC)$/i.test(raridade ?? '')
  return {
    slot, raridade, linhas,
    nome: (raro ? l[1] : info?.name ?? l[1]) ?? 'item sem nome',
    base: info?.baseName ?? (raro ? l[2] : undefined),
    chave: l.filter((x) => !/^Unique ID:/.test(x)).join('\n')
  }
}

const atributosXml = (tag: string): Record<string, string> => Object.fromEntries([...tag.matchAll(/([\w:]+)="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]))
const semEntidades = (s: string): string => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&')

/** Joias nos encaixes da árvore em uso (o motor lista só as partes do equipamento; as joias estão no XML da build). */
export function joiasDoXml(xml: string, nosPegos: Set<number>): FotoItem[] {
  const arvore = xml.match(/<Tree\b([^>]*)>([\s\S]*?)<\/Tree>/)
  if (!arvore) return []
  const specs = [...arvore[2]!.matchAll(/<Spec\b[^>]*?(?:\/>|>[\s\S]*?<\/Spec>)/g)].map((m) => m[0])
  const spec = specs[(Number(atributosXml(arvore[1]!).activeSpec) || 1) - 1]
  if (!spec) return []
  const itens = new Map([...xml.matchAll(/<Item\b([^>]*)>([\s\S]*?)<\/Item>/g)].map((m) => [atributosXml(m[1]!).id, m[2]!]))
  const out: FotoItem[] = []
  for (const s of spec.matchAll(/<Socket\b([^>]*)\/?>/g)) {
    const a = atributosXml(s[1]!)
    const txt = itens.get(a.itemId)
    if (!txt || a.itemId === '0' || !nosPegos.has(Number(a.nodeId))) continue
    out.push(lerItemPob('Jewel', semEntidades(txt.replace(/<[^>]+>/g, ''))))
  }
  return out
}

/** sha1 do nome do personagem que o PoB guarda ao importar (o mesmo personagem tem sempre o mesmo). */
export const hashPersonagem = (xml: string): string | undefined => atributosXml(xml.match(/<Import\b[^>]*>/)?.[0] ?? '').lastCharacterHash || undefined

export function conteudoDe(equip: EquippedSlot[], gemas: GemGroups, arvore: TreeState, xml: string): FotoConteudo {
  const nos: FotoNo[] = arr(arvore.nodes).filter((n) => n.alloc).map((n) => ({
    id: n.id, nome: n.name, tipo: n.type, stats: arr(n.stats),
    ...(n.attribute ? { atributo: true } : {}), ...(n.ascendancy ? { ascensao: true } : {}), ...(n.weaponSet ? { conjunto: n.weaponSet } : {})
  }))
  const grupos: FotoGrupo[] = []
  for (const g of arr(gemas.groups)) {
    // grupo que vem de item muda com o item; grupo desligado não conta na build
    if (g.enabled === false || (g as { source?: string }).source) continue
    const ligadas = arr(g.gems).filter((x) => x.enabled !== false)
    const f = (x: (typeof ligadas)[number]): FotoGema => ({ nome: x.name ?? 'gema sem nome', nivel: x.level, qualidade: x.quality })
    const ativas = ligadas.filter((x) => !x.support).map(f)
    if (ativas.length) grupos.push({ ativas, suportes: ligadas.filter((x) => x.support).map(f) })
  }
  return {
    itens: [...arr(equip).filter((e) => e.raw).map((e) => lerItemPob(e.slot, e.raw!, e.item)), ...joiasDoXml(xml, new Set(nos.map((n) => n.id)))],
    grupos, nos
  }
}

export function medidaDe(s: BuildSummary, sk: SkillList, contexto: FotoContexto): FotoMedida {
  const m = new Map<string, number | undefined>()
  const golpes = new Set<string>()
  for (const g of arr(sk.groups)) {
    if (g.enabled === false) continue
    for (const a of arr(g.actives)) {
      if (!a.name) continue
      if (a.golpe) golpes.add(a.name)
      // golpe médio não é dano por segundo: fica sem dado
      const dps = a.disableReason || a.golpe ? undefined : a.CombinedDPS
      const antes = m.get(a.name)
      m.set(a.name, dps === undefined ? antes : antes === undefined ? dps : Math.max(antes, dps))
    }
  }
  const skill = s.mainSkill?.name
  // a principal usa o número do resumo (o mesmo da lateral)
  if (skill && !s.mainSkill?.disableReason && !golpes.has(skill) && s.stats.CombinedDPS !== undefined) m.set(skill, s.stats.CombinedDPS)
  return { stats: s.stats, skill, habilidades: [...m].map(([nome, dps]) => ({ nome, dps })), contexto }
}

/** texto que identifica o conteúdo da foto: igual ao da última = nada mudou, não guarda outra */
export function assinatura(s: Pick<BuildSummary, 'className' | 'ascendancy' | 'level'>, c: FotoConteudo): string {
  const itens = c.itens.map((i) => `${i.slot}|${i.chave}`).sort()
  const grupos = c.grupos.map((g) => JSON.stringify(g)).sort()
  const nos = c.nos.map((n) => `${n.id}:${n.atributo ? n.nome : ''}:${n.conjunto ?? 0}`).sort()
  return JSON.stringify([s.className, s.ascendancy, s.level, itens, grupos, nos])
}

export const mesmasContas = (a: FotoContexto, b: FotoContexto): boolean => diferencasContas(a, b).length === 0
/** o que muda entre as contas de duas medidas, em palavras */
export function diferencasContas(a: FotoContexto, b: FotoContexto): string[] {
  const d: string[] = []
  if (a.pob !== b.pob) d.push('versão do PoB')
  if (a.alvo !== b.alvo) d.push('alvo das contas')
  if (a.penalidade !== b.penalidade) d.push('penalidade de resistência')
  if (a.comoNoJogo !== b.comoNoJogo) d.push('"Como no painel do jogo"')
  if (a.danoNoAlvo !== b.danoNoAlvo) d.push('"Dano no alvo"')
  if (a.potencial !== b.potencial) d.push('"Potencial"')
  if (a.buildInteira !== b.buildInteira) d.push('"Build inteira"')
  if (a.inimigoAndando !== b.inimigoAndando) d.push('"Inimigo andando"')
  if (a.rajada !== b.rajada) d.push('lançamentos por rajada')
  if (a.honesta !== b.honesta || a.ligarSozinho !== b.ligarSozinho) d.push('Configuração (aba Condições)')
  return d
}

/** dano da habilidade escolhida na foto; ausente = a build não tinha a habilidade ou o PoB não calculou */
export const dpsDe = (m: FotoMedida, nome: string | undefined): number | undefined => m.habilidades.find((h) => h.nome === nome)?.dps

/** a que sobra de `a` depois de tirar, um a um, o que também está em `b` */
function sobra<T>(a: T[], b: T[], chave: (x: T) => string): T[] {
  const n = new Map<string, number>()
  for (const x of b) n.set(chave(x), (n.get(chave(x)) ?? 0) + 1)
  return a.filter((x) => { const k = n.get(chave(x)) ?? 0; if (k > 0) { n.set(chave(x), k - 1); return false } return true })
}
const id = (x: string): string => x
const familia = (slot: string): string => slot.replace(/ \d+$/, '')
const tituloItem = (i: FotoItem): string => (i.base && i.base !== i.nome ? `${i.nome} (${i.base})` : i.nome)

function diffItens(a: FotoItem[], b: FotoItem[]): DiffItem[] {
  // o mesmo item em outro lugar da mesma família (Anel 1 para Anel 2, outro encaixe) não é troca
  const k = (i: FotoItem): string => `${familia(i.slot)}|${i.chave}`
  const saem = sobra(a, b, k)
  const entram = sobra(b, a, k)
  const out: DiffItem[] = []
  const par = (e: FotoItem, s: FotoItem): void => {
    saem.splice(saem.indexOf(s), 1)
    out.push({ slot: e.slot, tipo: e.nome === s.nome && e.base === s.base ? 'mudou' : 'trocou', de: tituloItem(s), para: tituloItem(e), mais: sobra(e.linhas, s.linhas, id), menos: sobra(s.linhas, e.linhas, id) })
  }
  const testes: ((e: FotoItem, s: FotoItem) => boolean)[] = [
    (e, s) => familia(e.slot) === familia(s.slot) && e.nome === s.nome && e.base === s.base,
    (e, s) => e.slot === s.slot,
    (e, s) => familia(e.slot) === familia(s.slot)
  ]
  let resto = entram
  for (const t of testes) resto = resto.filter((e) => { const s = saem.find((x) => t(e, x)); if (s) par(e, s); return !s })
  for (const e of resto) out.push({ slot: e.slot, tipo: 'entrou', para: tituloItem(e), mais: e.linhas, menos: [] })
  for (const s of saem) out.push({ slot: s.slot, tipo: 'saiu', de: tituloItem(s), mais: [], menos: s.linhas })
  return out
}

function diffGemas(a: FotoGrupo[], b: FotoGrupo[], nome: (en: string) => string): DiffGrupo[] {
  const chaves = (l: FotoGrupo[]): Map<string, FotoGrupo> => {
    const m = new Map<string, FotoGrupo>()
    for (const g of l) { const k = g.ativas.map((x) => x.nome).sort().join(' + '); let n = 1; while (m.has(`${k}#${n}`)) n++; m.set(`${k}#${n}`, g) }
    return m
  }
  const ma = chaves(a)
  const mb = chaves(b)
  const rot = (g: FotoGrupo): string => g.ativas.map((x) => nome(x.nome)).join(' + ')
  const sup = (g: FotoGrupo): string[] => (g.suportes.length ? [`suportes: ${g.suportes.map((x) => nome(x.nome)).join(', ')}`] : [])
  const out: DiffGrupo[] = []
  for (const [k, g] of mb) {
    const v = ma.get(k)
    if (!v) { out.push({ nome: rot(g), tipo: 'entrou', mudancas: sup(g) }); continue }
    const mud: string[] = []
    for (const s of sobra(g.suportes, v.suportes, (x) => x.nome)) mud.push(`+ suporte ${nome(s.nome)}`)
    for (const s of sobra(v.suportes, g.suportes, (x) => x.nome)) mud.push(`− suporte ${nome(s.nome)}`)
    for (const x of [...g.ativas, ...g.suportes]) {
      const y = [...v.ativas, ...v.suportes].find((z) => z.nome === x.nome)
      if (!y) continue
      if (x.nivel !== y.nivel) mud.push(`${nome(x.nome)}: nível ${y.nivel ?? 'sem dado'} → ${x.nivel ?? 'sem dado'}`)
      if (x.qualidade !== y.qualidade) mud.push(`${nome(x.nome)}: qualidade ${y.qualidade ?? 'sem dado'} → ${x.qualidade ?? 'sem dado'}`)
    }
    if (mud.length) out.push({ nome: rot(g), tipo: 'mudou', mudancas: mud })
  }
  for (const [k, g] of ma) if (!mb.has(k)) out.push({ nome: rot(g), tipo: 'saiu', mudancas: sup(g) })
  return out
}

const ORDEM_NO: Record<string, number> = { Keystone: 0, Notable: 1, Socket: 2 }
function juntarNos(l: FotoNo[], nome: (n: FotoNo) => string): DiffNo[] {
  const m = new Map<string, DiffNo>()
  for (const n of l) {
    const k = `${n.nome}|${n.stats.join('|')}|${n.tipo}`
    const x = m.get(k)
    if (x) x.vezes++
    else m.set(k, { nome: nome(n), tipo: n.tipo, stats: n.stats, vezes: 1 })
  }
  return [...m.values()].sort((x, y) => (ORDEM_NO[x.tipo] ?? 3) - (ORDEM_NO[y.tipo] ?? 3) || y.vezes - x.vezes || x.nome.localeCompare(y.nome))
}

export interface Nomes { gema: (en: string) => string; no: (n: FotoNo) => string; linha: (en: string) => string }
const CRU: Nomes = { gema: id, no: (n) => n.nome, linha: id }

/** o que mudou da foto `a` para a foto `b` */
export function compararFotos(a: FotoConteudo, b: FotoConteudo, n: Nomes = CRU): DiffFotos {
  // escolha de atributo trocada no mesmo nó conta como um nó que saiu e outro que entrou, sem gastar ponto
  const k = (x: FotoNo): string => `${x.id}:${x.atributo ? x.nome : ''}`
  const mais = sobra(b.nos, a.nos, k)
  const menos = sobra(a.nos, b.nos, k)
  const linhas = (d: DiffNo): DiffNo => ({ ...d, stats: d.stats.map(n.linha) })
  return {
    itens: diffItens(a.itens, b.itens).map((d) => ({ ...d, mais: d.mais.map(n.linha), menos: d.menos.map(n.linha) })),
    gemas: diffGemas(a.grupos, b.grupos, n.gema),
    nosMais: juntarNos(mais, n.no).map(linhas), nosMenos: juntarNos(menos, n.no).map(linhas),
    pontosMais: mais.length, pontosMenos: menos.length
  }
}
