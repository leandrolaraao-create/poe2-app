// Fase 13 (Leandro 17/12/2026): filtro de loot (.filter) gerado pela build importada ou pela etapa do guia.
// Sintaxe: página oficial https://www.pathofexile.com/item-filter/about (condições e ações, conferida em 24/12/2026) e
// classes/bases da 1.0 no post oficial https://pathofexile2.com/community/post/1420.
// O que o filtro lê: classe, base, raridade, nível do item, defesas da base, nível de queda e o NOME do mod
// (HasExplicitMod). Ele não lê o valor do mod nem o nome do item único: isso fica "sem dado", nada é suposto.
// O jogo usa o primeiro bloco que serve, então a ordem é: mods, base com nível, base, único, mesma defesa, esconder.
import type { EquippedSlot } from './engine'
import type { ModRankSlot } from './modRank'

export interface FiltroDados {
  fonte: string
  jogo: string
  tags: string[]
  /** n nome, c classe do filtro, q nível de queda, d defesas (A armadura, E evasão, S escudo de energia), t tags, o base comum de onde sai a Runeforged/Runemastered, p nome no PoB quando é outro */
  bases: { n: string; c: string; q: number; d: string; t: number[]; o?: string; p?: string }[]
  /** id, nome do mod no jogo, grupo, nível, tags onde nasce (negativa, ~tag = não nasce) */
  mods: [string, string, string, number, number[]][]
}

/** esconder: nada; normais e mágicos das armas que a build não usa; ou também os raros */
export type Esconder = 'nada' | 'normais' | 'raros'

export interface FiltroOpcoes {
  /** quantos mods da build o item precisa ter no bloco dos mods */
  minMods: number
  esconder: Esconder
  /** filtro da pessoa (ex.: o do FilterBlade) que continua valendo para o resto, pela linha Import */
  importar?: string
}

export interface FiltroPeca {
  slot: string
  classe: string
  /** bases destacadas: a da build e, na Runeforged/Runemastered, a comum de onde ela sai */
  bases: string[]
  unico: boolean
  defesa: string
  /** nível de queda da base da build */
  queda: number
  /** nível do item para os mods escolhidos poderem nascer; ausente = sem dado */
  ilvl?: number
  mods: { grupo: string; linha: string; nomes: string[]; ganho: number }[]
  /** nomes que o filtro confundiria com outro mod da mesma classe */
  ambiguos: string[]
}

export interface FiltroResultado {
  texto: string
  pecas: FiltroPeca[]
  avisos: string[]
  blocos: number
}

/** prefixos e sufixos que entram por peça: um raro tem no máximo 3 de cada */
export const MODS_POR_TIPO = 3

// Classes de arma e mão secundária confirmadas para a 1.0 no post oficial 1420, mais aljava. Machado, garra e mangual
// existem nas tabelas do jogo, mas não no post: ficam fora do "esconder".
export const CLASSES_ARMA = ['Bows', 'Crossbows', 'Wands', 'Sceptres', 'Staves', 'Quarterstaves', 'Spears', 'Talismans', 'Traps', 'Daggers',
  'One Hand Swords', 'Two Hand Swords', 'One Hand Maces', 'Two Hand Maces', 'Tower Shields', 'Crest Shields', 'Targes', 'Bucklers', 'Foci', 'Quivers']

/** a primeira tag da lista do mod que a base tem decide (mesma regra do PoB e do jogo) */
function nasce(chaves: number[], tags: Set<number>, padrao: number): boolean {
  for (const k of chaves) {
    const t = k < 0 ? ~k : k
    if (t === padrao || tags.has(t)) return k >= 0
  }
  return false
}

const semRepetir = <T>(l: T[]): T[] => [...new Set(l)]

/** o que a build pede em cada peça. `rank` = ranking de atributos da fase 9 na mesma build (ausente = sem mods) */
export function pecasDoFiltro(equipado: EquippedSlot[], rank: ModRankSlot[] | undefined, d: FiltroDados): { pecas: FiltroPeca[]; avisos: string[] } {
  const padrao = d.tags.indexOf('default')
  const pecas: FiltroPeca[] = []
  const avisos: string[] = []
  for (const e of equipado) {
    if (!e.item) continue
    const iguais = d.bases.filter((b) => b.n === e.item!.baseName || b.p === e.item!.baseName)
    // o jogo tem bases diferentes com o mesmo nome (Runeforged Sacrificial Regalia existe com 4 defesas): vale a das
    // defesas que o PoB calculou para a peça
    const pr = e.item.props && !Array.isArray(e.item.props) ? e.item.props : undefined
    const def = pr ? `${pr.armour ? 'A' : ''}${pr.evasion ? 'E' : ''}${pr.energyShield ? 'S' : ''}` : ''
    const base = (def && iguais.length > 1 ? iguais.find((b) => b.d === def) : undefined) ?? iguais[0]
    if (!base) { avisos.push(`${e.item.baseName ?? e.item.name ?? e.slot}: base sem dado nos arquivos do jogo, fora do filtro.`); continue }
    const unico = /^(unique|relic)$/i.test(e.item.rarity ?? '')
    const p: FiltroPeca = { slot: e.slot, classe: base.c, bases: semRepetir(base.o ? [base.n, base.o] : [base.n]), unico, defesa: base.d, queda: base.q, mods: [], ambiguos: [] }
    pecas.push(p)
    // no lugar de um único o ranking mediria mods em cima do único: não diz que raro procurar
    if (unico) continue
    const linhas = (rank?.find((s) => s.slot === e.slot)?.rows ?? []).filter((r) => (r.nota.valor ?? 0) > 0)
    const alvo = (['Prefix', 'Suffix'] as const).flatMap((t) => linhas.filter((r) => r.type === t).slice(0, MODS_POR_TIPO))
    if (!alvo.length) continue
    p.ilvl = Math.max(...alvo.map((r) => r.level))
    const tagsBase = new Set(base.t)
    const daBase = d.mods.filter((m) => nasce(m[4], tagsBase, padrao))
    // tier do nível da build, o logo abaixo e todos os acima
    const escolhidos = new Map<string, Set<string>>()
    for (const r of alvo) {
      const tiers = daBase.filter((m) => m[2] === r.group).sort((a, b) => a[3] - b[3])
      const i = tiers.findIndex((m) => m[0] === r.id)
      if (i >= 0) escolhidos.set(r.group, new Set(tiers.slice(Math.max(0, i - 1)).map((m) => m[0])))
    }
    const ids = new Set([...escolhidos.values()].flatMap((s) => [...s]))
    // o filtro compara pedaço do nome: nome que também está num mod não escolhido da mesma classe não serve
    const tagsClasse = d.bases.filter((b) => b.c === base.c).map((b) => new Set(b.t))
    const outros = d.mods.filter((m) => !ids.has(m[0]) && tagsClasse.some((t) => nasce(m[4], t, padrao))).map((m) => m[1])
    for (const r of alvo) {
      const nomes = semRepetir(d.mods.filter((m) => escolhidos.get(r.group)?.has(m[0])).map((m) => m[1]))
      const bons = nomes.filter((n) => !outros.some((o) => o.includes(n)))
      p.ambiguos.push(...nomes.filter((n) => !bons.includes(n)))
      p.mods.push({ grupo: r.group, linha: r.test.join(' / '), nomes: bons, ganho: r.nota.valor! })
    }
  }
  return { pecas, avisos }
}

const aspas = (l: string[]): string => l.map((x) => `"${x}"`).join(' ')
type Estilo = { fonte: number; texto: string; borda: string; fundo: string; som?: string; efeito?: string; icone?: string }
const ESTILO = {
  mods: { fonte: 45, texto: '255 255 255 255', borda: '214 92 255 255', fundo: '74 16 110 255', som: '1 300', efeito: 'Purple', icone: '0 Purple Star' },
  baseNivel: { fonte: 45, texto: '20 20 20 255', borda: '255 255 255 255', fundo: '72 214 160 255', som: '3 300', efeito: 'Green', icone: '0 Green Diamond' },
  base: { fonte: 42, texto: '120 240 190 255', borda: '72 214 160 255', fundo: '12 52 40 240', efeito: 'Green Temp', icone: '1 Green Diamond' },
  unico: { fonte: 45, texto: '255 255 255 255', borda: '255 140 40 255', fundo: '130 58 6 255', som: '3 300', efeito: 'Orange', icone: '0 Orange Star' },
  melhor: { fonte: 42, texto: '255 240 120 255', borda: '255 220 60 255', fundo: '60 50 5 240', icone: '1 Yellow Circle' },
  mesma: { fonte: 38, texto: '255 240 120 255', borda: '140 120 40 255', fundo: '25 22 5 220' }
} satisfies Record<string, Estilo>

function bloco(titulo: string, cond: string[], e?: Estilo): string {
  const l = [`${e ? 'Show' : 'Hide'} # ${titulo}`, ...cond]
  if (e) {
    l.push(`SetFontSize ${e.fonte}`, `SetTextColor ${e.texto}`, `SetBorderColor ${e.borda}`, `SetBackgroundColor ${e.fundo}`)
    if (e.som) l.push(`PlayAlertSound ${e.som}`)
    if (e.efeito) l.push(`PlayEffect ${e.efeito}`)
    if (e.icone) l.push(`MinimapIcon ${e.icone}`)
  }
  return l.join('\n\t')
}

/** nome de arquivo aceito no Import: sem caminho nem aspas, com .filter no fim */
export function nomeDeFiltro(v: string | undefined): string | undefined {
  const s = (v ?? '').trim()
  if (!s || /["\\/:*?<>|\r\n]/.test(s)) return undefined
  return /\.filter$/i.test(s) ? s : `${s}.filter`
}

const DEFESA_PT: Record<string, string> = { A: 'armadura', E: 'evasão', S: 'escudo de energia' }
export const defesaPt = (d: string): string => [...d].map((c) => DEFESA_PT[c]).join(' + ')

export function gerarFiltro(cab: { nome: string; nivel?: number }, pecas: FiltroPeca[], o: FiltroOpcoes, d: FiltroDados): FiltroResultado {
  const avisos: string[] = []
  const cond = { mods: [] as string[], baseNivel: [] as string[], base: [] as string[], unico: [] as string[], melhor: [] as string[], mesma: [] as string[], fim: [] as string[] }
  const comuns = pecas.filter((p) => !p.unico)
  const min = Math.max(1, Math.min(6, Math.floor(o.minMods) || 2))

  for (const classe of semRepetir(comuns.map((p) => p.classe))) {
    const ps = comuns.filter((p) => p.classe === classe)
    const grupos = new Map<string, string[]>()
    for (const m of ps.flatMap((p) => p.mods)) grupos.set(m.grupo, semRepetir([...(grupos.get(m.grupo) ?? []), ...m.nomes]))
    const uteis = [...grupos.values()].filter((n) => n.length)
    if (uteis.length >= min) cond.mods.push(bloco(`${classe}: ${min} ou mais mods da build`, ['Rarity Magic Rare', `Class == "${classe}"`, `HasExplicitMod >=${min} ${aspas(semRepetir(uteis.flat()))}`], ESTILO.mods))
    else if (uteis.length) avisos.push(`${classe}: só ${uteis.length} mod da build tem nome que o filtro reconhece, menos que o mínimo de ${min}: sem bloco de mods.`)
  }
  // base: a mesma base em duas peças (dois anéis) vira um bloco só, com o menor nível pedido
  const porBase = new Map<string, { bases: string[]; ilvl?: number }>()
  for (const p of comuns) {
    const k = p.bases.join('|')
    const a = porBase.get(k)
    porBase.set(k, { bases: p.bases, ilvl: a?.ilvl !== undefined && p.ilvl !== undefined ? Math.min(a.ilvl, p.ilvl) : a?.ilvl ?? p.ilvl })
  }
  for (const b of porBase.values()) {
    if (b.ilvl !== undefined) cond.baseNivel.push(bloco(`base da build com nível para os mods: ${b.bases[0]}`, ['Rarity Normal Magic Rare', `ItemLevel >= ${b.ilvl}`, `BaseType == ${aspas(b.bases)}`], ESTILO.baseNivel))
  }
  const todas = semRepetir(comuns.flatMap((p) => p.bases))
  if (todas.length) cond.base.push(bloco('bases da build', ['Rarity Normal Magic Rare', `BaseType == ${aspas(todas)}`], ESTILO.base))
  const unicos = semRepetir(pecas.filter((p) => p.unico).flatMap((p) => p.bases))
  if (unicos.length) {
    cond.unico.push(bloco('únicos na base dos únicos da build', ['Rarity Unique', `BaseType == ${aspas(unicos)}`], ESTILO.unico))
    avisos.push('Únicos: o filtro não lê o nome do único, só a base. Outro único na mesma base também acende.')
  }
  // raros do mesmo tipo: mesma classe e as mesmas defesas da base
  const tipos = new Map<string, FiltroPeca>()
  for (const p of comuns) {
    if (/Flasks|Charms/.test(p.classe)) continue // só normais e mágicos
    const k = `${p.classe}|${p.defesa}`
    const a = tipos.get(k)
    if (!a || p.queda < a.queda) tipos.set(k, p)
  }
  for (const p of tipos.values()) {
    const c = ['Rarity Rare', `Class == "${p.classe}"`]
    if (p.defesa) c.push(...([['A', 'BaseArmour'], ['E', 'BaseEvasion'], ['S', 'BaseEnergyShield']] as const).map(([l, n]) => (p.defesa.includes(l) ? `${n} > 0` : `${n} = 0`)))
    const t = `${p.classe}${p.defesa ? ` de ${defesaPt(p.defesa)}` : ''}`
    cond.melhor.push(bloco(`raro, ${t}, base do nível da build ou maior`, [...c, `DropLevel >= ${p.queda}`], ESTILO.melhor))
    cond.mesma.push(bloco(`raro, ${t}`, c, ESTILO.mesma))
  }
  if (o.esconder !== 'nada') {
    const usadas = new Set(pecas.map((p) => p.classe))
    if (!pecas.some((p) => /^Weapon 1/.test(p.slot))) avisos.push('A build não tem arma equipada: nada foi escondido.')
    else {
      const fora = CLASSES_ARMA.filter((c) => !usadas.has(c))
      cond.fim.push(bloco('armas e mão secundária que a build não usa', [`Rarity Normal Magic${o.esconder === 'raros' ? ' Rare' : ''}`, `Class == ${aspas(fora)}`]))
      avisos.push(`Escondidos: ${o.esconder === 'raros' ? 'normais, mágicos e raros' : 'normais e mágicos'} das classes de arma que a build não usa, mesmo os que valeriam para vender.`)
    }
  }
  const imp = nomeDeFiltro(o.importar)
  if (o.importar?.trim() && !imp) avisos.push('O nome do outro filtro não serve: use só o nome do arquivo, sem a pasta.')
  if (imp) cond.fim.push(`# o resto segue o seu outro filtro (mesma pasta)\nImport "${imp}" Optional`)
  if (pecas.some((p) => p.ambiguos.length)) avisos.push('Alguns nomes de mod ficaram de fora porque o filtro os confundiria com outro mod da mesma peça.')

  const partes = [cond.mods, cond.baseNivel, cond.base, cond.unico, cond.melhor, cond.mesma, cond.fim].flat()
  const linhaUnica = (s: string) => s.replace(/[\r\n]+/g, ' ')
  const texto = [
    `# Filtro gerado pelo app a partir de: ${linhaUnica(cab.nome)}${cab.nivel ? ` (nível ${cab.nivel})` : ''}`,
    `# Classes, bases e nomes de mods: arquivos oficiais do jogo, patch ${d.jogo}. Gere de novo quando a build ou a etapa mudar.`,
    '# O filtro lê o nome do mod, não o valor. O que não aparece aqui fica como o jogo mostra.',
    '', partes.join('\n\n'), ''
  ].join('\n')
  return { texto, pecas, avisos, blocos: partes.length }
}
