// Fase 14 (24/12/2026): alerta de patch. Cruza a lista do que mudou de uma versão do jogo para outra (gerada por
// scripts/patch/ a partir das tabelas oficiais do jogo e dos textos do PoB) com as peças da build. Nada é estimado:
// cada mudança diz a fonte, e o efeito nos números só sai de uma conta do PoB (HistoricoApp.impactoMotor).
import type { FotoConteudo, FotoGema, FotoItem } from './historico'

/** jogo = a tabela oficial mudou; texto = só a redação mudou; pob = correção de dado do PoB, não é o patch */
export type FonteMudanca = 'jogo' | 'texto' | 'pob'
export interface PatchVersao { jogo: string; pob: string; pobVersao: string }
type Campos = Record<string, [number | null, number | null]>
export interface PatchSkill {
  id: string; nome: string; gemas: string[]; suporte: boolean; tipo: 'mudou' | 'nova' | 'saiu'; fonte: FonteMudanca
  /** faixas de nível com a mesma mudança */
  niveis?: { n: [number, number]; menos: string[]; mais: string[]; campos?: Campos }[]
  /** linhas da qualidade, a 20% */
  qualidade?: [string[], string[]]
  /** tempo de uso em segundos */
  tempo?: [number | null, number | null]
  descricao?: [string, string]
}
export interface PatchNo { id: number; nome: string; no: string; tipo: 'mudou' | 'novo' | 'saiu'; ascensao?: string; nomeAntes?: string; cortadas?: number[]; menos: string[]; mais: string[]; fonte: FonteMudanca }
export interface PatchMod { id: string; onde: 'equipamento' | 'joia' | 'frasco' | 'patua' | 'moeda'; tipo: 'mudou' | 'saiu'; menos: string[]; mais: string[]; antes: string; depois: string; fonte: FonteMudanca; ambiguo: boolean }
export interface PatchPeca { nome: string; tipo: 'mudou' | 'nova' | 'novo' | 'saiu'; menos: string[]; mais: string[]; fonte: FonteMudanca }
export interface PatchTermo { id: string; termo: string; tipo: 'mudou' | 'novo' | 'saiu'; menos: string[]; mais: string[] }
export interface PatchLigacao { tipo: 'nova' | 'removida'; papel: 'aplica' | 'consome'; estado: string; chave: string; texto: string; nome?: string; fonte: FonteMudanca }
export interface PatchDados {
  de: PatchVersao; para: PatchVersao
  skills: PatchSkill[]; semTexto: { id: string; nome: string; gemas: string[] }[]; nos: PatchNo[]; mods: PatchMod[]; modsNovos: number
  bases: PatchPeca[]; unicos: PatchPeca[]; glossario: PatchTermo[]
  ligacoes: PatchLigacao[]; estados: Record<string, { en: string; pt?: string }>; gemaIds: Record<string, string[]>
}
/** o grafo de condições em uso no app (src/shared/data/condicoes.json) */
export interface Grafo { aplica: { estado: string; chave: string }[]; consome: { estado: string; chave: string }[] }

export type Lugar = 'habilidade' | 'suporte' | 'no' | 'item' | 'glossario'
export interface Impacto {
  lugar: Lugar
  /** a peça da build */
  peca: string
  /** id do nó, quando a peça é da árvore */
  no?: number
  /** onde ela está: slot do item, grupo da gema, nível */
  detalhe?: string
  fonte: FonteMudanca
  menos: string[]
  mais: string[]
  /** o que a pessoa precisa saber antes de confiar na linha */
  avisos: string[]
}
export interface Sinergia { tipo: 'nova' | 'removida'; estado: string; peca: string; naBuild: boolean; papel: 'aplica' | 'consome'; texto: string; com: string[]; fonte: FonteMudanca }
export interface ImpactoPatch {
  de: PatchVersao; para: PatchVersao
  impactos: Impacto[]
  sinergias: Sinergia[]
  /** tudo o que o patch mudou, para dizer "nada disto está na sua build" com o tamanho da lista */
  total: { jogo: number; texto: number; pob: number }
}

const NUM = /\d+(?:\.\d+)?/g
const FAIXA = /\(-?\d+(?:\.\d+)?--?\d+(?:\.\d+)?\)/g
/** mesmo texto com números trocados por # (igual a normText no engine/bridge.lua) */
export const modelo = (t: string): string => t.replace(FAIXA, '#').replace(NUM, '#').replace(/\s+/g, ' ').trim().toLowerCase()
function faixas(t: string): [number, number][] {
  return [...t.matchAll(new RegExp(`\\((-?[\\d.]+)-(-?[\\d.]+)\\)|${NUM.source}`, 'g'))].map((m) => {
    const a = Number(m[1] ?? m[0])
    const b = Number(m[2] ?? m[0])
    return [Math.min(a, b), Math.max(a, b)]
  })
}
/** a linha do item (com o valor sorteado) cabe na linha do jogo (com a faixa)? */
export function cabe(linha: string, molde: string): boolean {
  if (modelo(linha) !== modelo(molde)) return false
  const a = faixas(linha)
  const b = faixas(molde)
  return a.length === b.length && a.every((x, i) => x[0] >= b[i]![0] && x[1] <= b[i]![1])
}

const CAMPO: Record<string, string> = {
  custoMana: 'Custo de mana', custoManaPerMinute: 'Custo de mana por minuto', custoLife: 'Custo de vida', custoLifePerMinute: 'Custo de vida por minuto', custoSpirit: 'Custo de spirit',
  critChance: 'Chance de crítico base (%)', baseMultiplier: 'Dano de ataque (multiplicador da arma)', attackSpeedMultiplier: 'Velocidade de ataque da habilidade (%)', attackTime: 'Tempo de ataque (ms)',
  cooldown: 'Recarga (s)', storedUses: 'Usos guardados', spiritReservationFlat: 'Spirit reservado', spiritReservationPercent: 'Spirit reservado (%)', reservationMultiplier: 'Multiplicador de reserva (%)', manaMultiplier: 'Multiplicador de custo (%)', duration: 'Duração (s)'
}
const val = (v: number | null): string => (v === null ? 'sem dado' : String(Math.round(v * 1000) / 1000).replace('.', ','))
function camposTxt(c: Campos | undefined, menos: string[], mais: string[]): void {
  for (const [k, [a, b]] of Object.entries(c ?? {})) { menos.push(`${CAMPO[k] ?? k}: ${val(a)}`); mais.push(`${CAMPO[k] ?? k}: ${val(b)}`) }
}

/** o que mudou numa habilidade para quem a usa neste nível e qualidade; undefined = nada muda para esta gema */
export function mudancaSkill(s: PatchSkill, nivel: number | undefined, qualidade: number | undefined): Pick<Impacto, 'menos' | 'mais' | 'avisos'> | undefined {
  if (s.tipo !== 'mudou') return { menos: [], mais: [], avisos: [s.tipo === 'saiu' ? 'saiu dos dados do jogo' : 'entrou agora nos dados'] }
  const menos: string[] = []
  const mais: string[] = []
  const avisos: string[] = []
  const f = nivel === undefined ? undefined : s.niveis?.find((x) => nivel >= x.n[0] && nivel <= x.n[1])
  if (f) { camposTxt(f.campos, menos, mais); menos.push(...f.menos); mais.push(...f.mais) }
  if (s.tempo) { menos.push(`Tempo de uso: ${val(s.tempo[0])} s`); mais.push(`Tempo de uso: ${val(s.tempo[1])} s`) }
  if (s.qualidade && (qualidade ?? 0) > 0) { menos.push(...s.qualidade[0].map((x) => `${x} (com 20% de qualidade)`)); mais.push(...s.qualidade[1].map((x) => `${x} (com 20% de qualidade)`)) }
  if (s.descricao) { menos.push(s.descricao[0]); mais.push(s.descricao[1]) }
  if (!f && s.niveis?.length) {
    if (nivel === undefined) avisos.push('sem dado do nível da gema: confira no jogo')
    else if (menos.length || mais.length) avisos.push('os números mudaram em outros níveis, não no seu')
    else return undefined
  }
  if (!menos.length && !mais.length && !avisos.length) return undefined
  return { menos, mais, avisos }
}

const ondeFica = (i: FotoItem): PatchMod['onde'] => (/^Jewel/.test(i.slot) ? 'joia' : /^Flask/.test(i.slot) ? 'frasco' : /^Charm/.test(i.slot) ? 'patua' : /Prospero's Coin/.test(i.base ?? '') ? 'moeda' : 'equipamento')
const concedida = (l: string): { nome: string; nivel?: number } | undefined => {
  const m = l.match(/^Grants Skill: (?:Level \(?(\d+)(?:-(\d+)\))? )?(.+)$/)
  // "Level (1-20)" = o nível acompanha o personagem: sem dado de qual é agora
  return m ? { nome: m[3]!, nivel: m[1] && !m[2] ? Number(m[1]) : undefined } : undefined
}
const EXISTENTE = 'O seu item pode ter ficado com o valor antigo. Confira no jogo.'
const FAIXA_NOVA = 'O que mudou é a faixa em que a linha nasce. O seu item pode ter ficado com o valor antigo: confira no jogo.'

export function cruzarPatch(p: PatchDados, c: FotoConteudo, grafo: Grafo): ImpactoPatch {
  const impactos: Impacto[] = []
  const vistos = new Set<string>()
  const por = (i: Impacto): void => { const k = JSON.stringify([i.lugar, i.peca, i.detalhe, i.menos, i.mais, i.avisos]); if (!vistos.has(k)) { vistos.add(k); impactos.push(i) } }

  // habilidades e suportes, no nível de cada gema da build
  for (const g of c.grupos) {
    const ver = (x: FotoGema, suporte: boolean): void => {
      for (const s of p.skills) {
        if (!s.gemas.includes(x.nome)) continue
        const m = mudancaSkill(s, x.nivel, x.qualidade)
        if (!m) continue
        const parte = s.nome !== x.nome ? ` · parte "${s.nome}"` : ''
        por({ lugar: suporte ? 'suporte' : 'habilidade', peca: x.nome, detalhe: suporte ? `apoia ${g.ativas.map((a) => a.nome).join(' + ')}${parte}` : `nível ${x.nivel ?? 'sem dado'} da gema${parte}`, fonte: s.fonte, ...m })
      }
      for (const s of p.semTexto) if (s.gemas.includes(x.nome)) por({ lugar: suporte ? 'suporte' : 'habilidade', peca: x.nome, detalhe: s.nome !== x.nome ? `parte "${s.nome}"` : undefined, fonte: 'jogo', menos: [], mais: [], avisos: ['um número interno mudou e nenhum texto do jogo diz qual: sem dado do efeito'] })
    }
    for (const x of g.ativas) ver(x, false)
    for (const x of g.suportes) ver(x, true)
  }
  // habilidade que vem de item ou de nó
  const daPeca = (linhas: string[], de: string): void => {
    for (const l of linhas) {
      const h = concedida(l)
      if (!h) continue
      for (const s of p.skills) {
        if (s.nome !== h.nome || s.suporte) continue
        const m = mudancaSkill(s, h.nivel, 0)
        if (m) por({ lugar: 'habilidade', peca: h.nome, detalhe: `vem de ${de}`, fonte: s.fonte, ...m })
      }
    }
  }

  // árvore
  const pegos = new Map(c.nos.map((n) => [n.id, n]))
  for (const n of p.nos) {
    const meu = pegos.get(n.id)
    if (!meu) continue
    const avisos: string[] = []
    if (n.tipo === 'saiu') avisos.push('este nó não existe mais na árvore: o ponto precisa ir para outro lugar')
    if (n.nomeAntes) avisos.push(`antes se chamava ${n.nomeAntes}`)
    for (const v of n.cortadas ?? []) { const o = pegos.get(v); if (o) avisos.push(`a ligação com ${o.nome} acabou: confira se a sua árvore continua ligada`) }
    // só a ligação com um nó que a build não usa mudou: nada muda para ela
    if (!n.menos.length && !n.mais.length && !avisos.length) continue
    por({ lugar: 'no', no: n.id, peca: n.nome, detalhe: n.ascensao ? `ascensão ${n.ascensao}` : undefined, fonte: n.fonte, menos: n.menos, mais: n.mais, avisos })
  }
  for (const n of c.nos) daPeca(n.stats, n.nome)

  // itens: linhas sorteadas, base e único
  for (const i of c.itens) {
    const detalhe = i.slot
    const unico = /^(UNIQUE|RELIC)$/i.test(i.raridade ?? '')
    const onde = ondeFica(i)
    if (unico) {
      for (const u of p.unicos) if (u.nome === i.nome && u.tipo === 'mudou') por({ lugar: 'item', peca: i.nome, detalhe, fonte: u.fonte, menos: u.menos, mais: u.mais, avisos: u.fonte === 'jogo' ? [EXISTENTE] : [] })
    } else {
      for (const m of p.mods) {
        if (m.onde !== onde || !m.menos.length || /^Unique/.test(m.id)) continue
        // o mod pode ter mais de uma linha: todas as que mudaram precisam estar no item
        const minhas = m.menos.map((x) => i.linhas.find((l) => cabe(l, x)))
        if (minhas.some((x) => !x)) continue
        por({ lugar: 'item', peca: i.nome, detalhe: `${detalhe} · ${minhas.join(' / ')}`, fonte: m.fonte, menos: [m.antes], mais: [m.depois || 'esta linha não nasce mais'], avisos: [...(m.fonte === 'jogo' ? [FAIXA_NOVA] : []), ...(m.ambiguo ? ['Outra linha do jogo tem o mesmo texto e não mudou: não dá para saber qual das duas é a sua.'] : [])] })
      }
    }
    for (const b of p.bases) if (b.nome === i.base && b.tipo !== 'nova') por({ lugar: 'item', peca: i.nome, detalhe: `${detalhe} · base ${b.nome}`, fonte: b.fonte, menos: b.menos.map(baseTxt), mais: b.mais.map(baseTxt), avisos: b.tipo === 'saiu' ? ['a base saiu dos dados do jogo'] : b.fonte === 'jogo' ? [EXISTENTE] : [] })
    daPeca(i.linhas, i.nome)
  }

  // glossário: palavra que aparece em alguma linha da build
  const linhasBuild = [...c.itens.flatMap((i) => i.linhas.map((l) => ({ l, de: i.nome }))), ...c.nos.flatMap((n) => n.stats.map((l) => ({ l, de: n.nome })))]
  for (const t of p.glossario) {
    if (t.tipo === 'novo') continue
    const re = new RegExp(`\\b${t.termo.replace(/s$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?\\b`, 'i')
    const de = [...new Set([...linhasBuild.filter((x) => re.test(x.l)).map((x) => x.de), ...c.grupos.flatMap((g) => [...g.ativas, ...g.suportes]).filter((g) => re.test(g.nome)).map((g) => g.nome)])]
    if (de.length) por({ lugar: 'glossario', peca: t.termo, detalhe: `citado em ${de.slice(0, 4).join(', ')}${de.length > 4 ? ` e mais ${de.length - 4}` : ''}`, fonte: 'jogo', menos: t.menos, mais: t.mais, avisos: [] })
  }

  const conta = (f: FonteMudanca): number => [...p.skills, ...p.nos, ...p.mods, ...p.bases, ...p.unicos].filter((x) => x.fonte === f).length + (f === 'jogo' ? p.glossario.length + p.semTexto.length : 0)
  return { de: p.de, para: p.para, impactos, sinergias: cruzarGrafo(p, c, grafo), total: { jogo: conta('jogo'), texto: conta('texto'), pob: conta('pob') } }
}

const BASE: Record<string, string> = {
  'armour.Armour': 'Armadura', 'armour.Evasion': 'Evasão', 'armour.EnergyShield': 'Escudo de energia', 'armour.Ward': 'Runic Ward', 'armour.BlockChance': 'Bloqueio', 'armour.MovementPenalty': 'Penalidade de movimento',
  'weapon.PhysicalMin': 'Dano físico mínimo', 'weapon.PhysicalMax': 'Dano físico máximo', 'weapon.CritChanceBase': 'Crítico', 'weapon.AttackRateBase': 'Ataques por segundo', 'weapon.Range': 'Alcance',
  'req.level': 'Nível exigido', 'req.str': 'Força exigida', 'req.dex': 'Destreza exigida', 'req.int': 'Inteligência exigida'
}
const baseTxt = (l: string): string => { const m = l.match(/^([a-z]+\.\w+)=(.+)$/); return m ? `${BASE[m[1]!] ?? m[1]}: ${m[2]!.replace('.', ',')}` : l }

/** Uso 7 do grafo de condições: sinergia nova ou removida entre uma peça que mudou e o que a build já tem. */
function cruzarGrafo(p: PatchDados, c: FotoConteudo, grafo: Grafo): Sinergia[] {
  if (!p.ligacoes.length) return []
  // chave do grafo -> nome da peça na build
  const pecas = new Map<string, Set<string>>()
  const add = (k: string, nome: string): void => { const s = pecas.get(k) ?? new Set(); s.add(nome); pecas.set(k, s) }
  for (const n of c.nos) add(`no:${n.id}`, n.nome)
  for (const i of c.itens) for (const l of i.linhas) add(`item:${modelo(l)}`, i.nome)
  for (const g of c.grupos) for (const x of [...g.ativas, ...g.suportes]) for (const id of p.gemaIds[x.nome] ?? []) add(`skill:${id}`, x.nome)
  const quem = (papel: 'aplica' | 'consome', estado: string): string[] => {
    const novas = p.ligacoes.filter((l) => l.tipo === 'nova' && l.papel === papel && l.estado === estado)
    return [...new Set([...grafo[papel].filter((x) => x.estado === estado), ...novas].flatMap((x) => [...(pecas.get(x.chave) ?? [])]))]
  }
  const out: Sinergia[] = []
  for (const l of p.ligacoes) {
    const minhas = [...(pecas.get(l.chave) ?? [])]
    const com = quem(l.papel === 'aplica' ? 'consome' : 'aplica', l.estado).filter((x) => !minhas.includes(x))
    // sem par na build não é sinergia dela; ligação que sumiu só interessa a quem usa a peça
    if (!com.length || (l.tipo === 'removida' && !minhas.length)) continue
    out.push({ tipo: l.tipo, estado: p.estados[l.estado]?.en ?? l.estado, peca: minhas.join(', ') || l.nome || 'linha de item', naBuild: minhas.length > 0, papel: l.papel, texto: l.texto, com, fonte: l.fonte })
  }
  return out.sort((a, b) => Number(b.naBuild) - Number(a.naBuild))
}

/** "0.26.0" x "0.28.0": o motor já tem os dados do patch? undefined = sem dado da versão do motor */
export function motorTemPatch(motor: string | undefined, p: Pick<PatchDados, 'para'>): boolean | undefined {
  if (!motor || !/^\d+(\.\d+)*$/.test(motor)) return undefined
  return !versaoMenor(motor, p.para.pobVersao)
}
function versaoMenor(x: string, y: string): boolean {
  const a = x.split('.').map(Number)
  const b = y.split('.').map(Number)
  for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] ?? 0) - (b[i] ?? 0); if (d) return d < 0 }
  return false
}
/**
 * Versões do PoB que mudaram o jeito de guardar a build: a foto antiga, aberta na nova, perde uma parte, e a queda não é
 * do patch. Tirar daqui quando o app converter a build antiga ao abrir.
 */
// PoB 0.28 passou as recompensas de missão para nós da árvore; o app converte a build antiga (as mesmas missões que o
// PoB 0.26 ligava), então a foto antiga e a nova voltam a ser comparáveis. Trava nova entra aqui quando houver.
const QUEBRAS: { versao: string; motivo: string }[] = []
export const quebraEntre = (de: string, para: string): string | undefined => QUEBRAS.find((q) => versaoMenor(de, q.versao) && !versaoMenor(para, q.versao))?.motivo

/** números da mesma foto antes e depois de trocar só a versão do motor */
export interface ImpactoMotor {
  de?: string; para?: string
  /** quando a foto foi guardada */
  quando: string
  linhas: { nome: string; antes?: number; depois?: number }[]
  /** por que não dá para comparar */
  aviso?: string
}
export interface PatchVisao { patches: ImpactoPatch[]; motor?: string; motorEmDia?: boolean; /** patch que a pessoa já marcou como visto */ visto: string }
