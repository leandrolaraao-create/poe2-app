// Fase 17: craft assistido. Conta pura, sem rede e sem motor.
// Fonte: data/craft/craft.json (arquivos oficiais do jogo). O que as fontes dizem e o app usa:
//  - quais mods podem nascer em cada base e em que nível (o arquivo só tem 1 ou 0: PODE ou NÃO PODE; a frequência não está nele);
//  - o texto de cada moeda, essência, liga e presságio (o que faz, o que garante) e o nível mínimo das versões Greater e Perfect;
//  - glossário: mágico = 1 prefixo + 1 sufixo; raro = 3 + 3; só 1 mod "Crafted" por item; Fractured não sai.
// Por isso a CHANCE de um mod aleatório é "sem dado": nunca é calculada nem suposta. O que é certo (essência, liga, lado do
// presságio, menor nível) entra na conta; do resto sai só aritmética: quantos usos cabem no preço do item pronto.

import type { CambioTabela } from './cambio'
import type { Anuncio, FiltroTrade } from './tradeLink'

export type Lado = 'P' | 'S'
export interface ModCraft {
  id: string
  /** nome do mod: inglês primeiro, depois as formas em português */
  n: [string, ...string[]]
  g: Lado
  /** 1 = mod de joia (só nasce em joia; os outros só nascem em equipamento) */
  j?: 1
  /** 1 = profanado: só vem de osso do Abyss, nunca de moeda */
  o?: 1
  /** nível do mod (nível de item mínimo) */
  l: number
  /** famílias: um item não tem dois mods da mesma */
  f: string[]
  /** marcas do mod que os nós da Genesis Tree usam (life, resistance, caster...) */
  a?: string[]
  /** tag e 1 (nasce) ou 0; vale a 1ª tag que a base tem */
  w: [string, number][]
  t: string[]
  /** ids do mod no trade oficial e a linha de cada um */
  h: [string, string][]
}
export interface BaseCraft {
  n: [string, ...string[]]; c: string; t: string[]; d: number
  /** 1 = joia: raro com 2 prefixos e 2 sufixos */
  j?: 1
  /** máximo de encaixes de runa da base no PoB (conta também os que só vêm por corrupção) */
  e?: number
  /** tipos de equipamento da base nas runas: o geral (weapon, armour, caster) e o próprio */
  r?: string[]
}
/** Nó da Genesis Tree que garante um tipo de mod, ou o nível mínimo dele (l), no anel, amuleto ou cinto que nasce dela */
export interface NoGenesis { c: string; n: string; t: string; q: string; l?: number }
/** Osso do Abyss: profana um raro (põe 1 mod profanado, revelado no Well of Souls) */
export interface OssoCraft {
  id: string
  n: [string, ...string[]]
  c: string[]
  /** nível de item máximo e nível mínimo do mod */
  max?: number
  min?: number
  /** marca que o osso acrescenta (ex.: breach_desecration, os mods da Brecha) */
  tag?: string
}
/** Runa, núcleo, ídolo ou outro item de encaixe (o jogo chama todos de Augment) */
export interface RunaCraft {
  id: string
  n: [string, ...string[]]
  /** Rune, Soul Core, Idol, Abyssal Eye, Congealed Mist */
  k: string
  /** nível exigido */
  q: number
  /** quantas iguais podem estar encaixadas; com lt, o limite é do grupo inteiro (ex.: Ancient Augment) */
  l?: number
  lt?: string
  /** 1 = presa ao encaixe: não sai nem pode ser trocada */
  presa?: 1
  /** 1 = entra também em item corrompido ou santificado */
  cor?: 1
  /** efeito por tipo de equipamento: t = linhas; b = linhas "Bonded" (só com a ascensão do Shaman) */
  em: Record<string, { t: string[]; b?: string[] }>
}
export interface EssenciaCraft {
  id: string
  n: [string, ...string[]]
  /** magico = passa um mágico para raro com 1 mod garantido; raro = tira 1 mod ao acaso e põe o garantido */
  tipo: 'magico' | 'raro'
  /** emoção líquida (joias): o presságio Crystallisation não vale para ela */
  emocao?: 1
  /** o mod garantido entra fixo (Fractured) */
  fixo?: 1
  /** c = classes; b = só esta base (joias) */
  da: { c: string[]; b?: string; m: string[]; w?: number[] }[]
}
export interface CraftDados { fonte: string; patch: string; mods: ModCraft[]; bases: BaseCraft[]; essencias: EssenciaCraft[]; minimo: Record<string, number>; runas: RunaCraft[]; ossos: OssoCraft[]; genesis: { presente: Record<string, string>; nos: NoGenesis[] } }

/** quanto cada runa ou mod de joia rende na build, pelo id; medida na peça usada hoje */
export interface MedidaCraft {
  base: string
  slot: string
  item: string
  linhas: Record<string, { nota?: number; dps?: number; golpes?: number; extras: string[]; semDado?: string }>
  ms: number
  parou?: boolean
}

/** nível das moedas aleatórias: 0 = comum, 1 = Greater, 2 = Perfect */
export type NivelMoeda = 0 | 1 | 2
export interface AlvoCraft {
  base: string
  ilvl: number
  /** ids dos mods: o menor tier que serve de cada um */
  mods: string[]
  /** ids das runas a encaixar (pode repetir) */
  runas?: string[]
}
export interface PlanoCraft extends AlvoCraft {
  /** essência ou liga que garante um dos mods */
  garantida?: string
  nivel: NivelMoeda
}

const M = 'Metadata/Items/Currency/'
export const MOEDA = {
  transmutacao: [M + 'CurrencyUpgradeToMagic', M + 'CurrencyUpgradeToMagic2', M + 'CurrencyUpgradeToMagic3'],
  aumento: [M + 'CurrencyAddModToMagic', M + 'CurrencyAddModToMagic2', M + 'CurrencyAddModToMagic3'],
  regal: [M + 'CurrencyUpgradeMagicToRare', M + 'CurrencyUpgradeMagicToRare2', M + 'CurrencyUpgradeMagicToRare3'],
  exalted: [M + 'CurrencyAddModToRare', M + 'CurrencyAddModToRare2', M + 'CurrencyAddModToRare3'],
  chaos: [M + 'CurrencyRerollRare', M + 'CurrencyRerollRare2', M + 'CurrencyRerollRare3'],
  anular: M + 'CurrencyRemoveMod'
} as const
/** presságios usados: só os que o câmbio oficial da liga 1.0 negocia (conferido em 24/12/2026) */
export const PRESSAGIO = {
  exaltar: { P: 'Omen of Sinistral Exaltation', S: 'Omen of Dextral Exaltation' },
  anular: { P: 'Omen of Sinistral Annulment', S: 'Omen of Dextral Annulment' },
  apagar: { P: 'Omen of Sinistral Erasure', S: 'Omen of Dextral Erasure' },
  cristalizar: { P: 'Omen of Sinistral Crystallisation', S: 'Omen of Dextral Crystallisation' },
  menor: 'Omen of Whittling',
  profanar: { P: 'Omen of Sinistral Necromancy', S: 'Omen of Dextral Necromancy' },
  /** "next Weapon or Jewellery Desecration attempt will guarantee a random ... modifier" */
  senhor: { ulaman_mod: 'Omen of the Sovereign', amanamu_mod: 'Omen of the Liege', kurgal_mod: 'Omen of the Blackblooded' } as Record<string, string>,
  /** o próximo Annulment tira só o mod profanado */
  luz: 'Omen of Light'
} as const
const NOMES: Record<string, string> = {
  [MOEDA.transmutacao[0]]: 'Orb of Transmutation', [MOEDA.transmutacao[1]]: 'Greater Orb of Transmutation', [MOEDA.transmutacao[2]]: 'Perfect Orb of Transmutation',
  [MOEDA.aumento[0]]: 'Orb of Augmentation', [MOEDA.aumento[1]]: 'Greater Orb of Augmentation', [MOEDA.aumento[2]]: 'Perfect Orb of Augmentation',
  [MOEDA.regal[0]]: 'Regal Orb', [MOEDA.regal[1]]: 'Greater Regal Orb', [MOEDA.regal[2]]: 'Perfect Regal Orb',
  [MOEDA.exalted[0]]: 'Exalted Orb', [MOEDA.exalted[1]]: 'Greater Exalted Orb', [MOEDA.exalted[2]]: 'Perfect Exalted Orb',
  [MOEDA.chaos[0]]: 'Chaos Orb', [MOEDA.chaos[1]]: 'Greater Chaos Orb', [MOEDA.chaos[2]]: 'Perfect Chaos Orb',
  [MOEDA.anular]: 'Orb of Annulment'
}
const LADO: Record<Lado, string> = { P: 'prefixo', S: 'sufixo' }
/** prefixos (e sufixos) que cabem num raro: 3 no equipamento (glossário do jogo) e 2 na joia (PoB: 4 mods no total) */
export const limiteRaro = (b: BaseCraft): number => (b.j ? 2 : 3)
export const ARTIFICE = "Artificer's Orb"
const outro = (l: Lado): Lado => (l === 'P' ? 'S' : 'P')

/** o tipo do mod: o texto sem os números (Healthy e Hale são o mesmo tipo em tiers diferentes) */
export const tipoDoMod = (m: ModCraft): string => `${m.g}|${m.t.join('\n').replace(/\(?-?\d+(?:\.\d+)?(?:--?\d+(?:\.\d+)?\))?/g, '#')}`

/** o mod é do tipo que o nó cita? '' = todos; prefix/suffix = o lado; caster_prefix = os dois */
function doTipo(m: ModCraft, q: string): boolean {
  if (!q) return true
  const x = /^(?:(.+)_)?(prefix|suffix)$/.exec(q)
  if (x) return (x[2] === 'prefix') === (m.g === 'P') && (!x[1] || doTipo(m, x[1]))
  return !!m.a?.includes(q) || m.f.some((f) => f.toLowerCase() === q)
}

export class Craft {
  private readonly porId = new Map<string, ModCraft>()
  private readonly basePorNome = new Map<string, BaseCraft>()
  constructor(readonly dados: CraftDados) {
    for (const m of dados.mods) this.porId.set(m.id, m)
    for (const b of dados.bases) for (const [i, n] of b.n.entries()) if (i === 0 || !this.basePorNome.has(n)) this.basePorNome.set(n, b)
  }
  mod(id: string): ModCraft | undefined { return this.porId.get(id) }
  base(nome: string): BaseCraft | undefined { return this.basePorNome.get(nome) }
  essencia(id?: string): EssenciaCraft | undefined { return id ? this.dados.essencias.find((e) => e.id === id) : undefined }

  nasce(m: ModCraft, b: BaseCraft): boolean {
    return !m.o && this.cabe(m, b.t, b)
  }
  /** a regra de nascimento do jogo: vale a primeira marca que a base tem */
  private cabe(m: ModCraft, marcas: string[], b: BaseCraft): boolean {
    if (!!m.j !== !!b.j) return false
    for (const [t, v] of m.w) if (t === 'default' || marcas.includes(t)) return v > 0
    return false
  }
  /** ossos que podem pôr este mod profanado na base com este nível de item */
  ossosDe(m: ModCraft, b: BaseCraft, ilvl: number): OssoCraft[] {
    if (!m.o || m.l > ilvl) return []
    return this.dados.ossos.filter((o) => o.c.includes(b.c) && (!o.max || ilvl <= o.max) && (!o.min || m.l >= o.min) && this.cabe(m, o.tag ? [...b.t, o.tag] : b.t, b))
  }
  /** o presságio que garante um mod do senhor do Abyss deste mod: só em arma e joalheria (anel e amuleto), pelo texto dele */
  pressagioSenhor(m: ModCraft, b: BaseCraft): string | undefined {
    if (!['Ring', 'Amulet'].includes(b.c) && !['weapon', 'caster'].includes(b.r?.[0] ?? '')) return undefined
    const t = m.w.find(([n, v]) => v > 0 && PRESSAGIO.senhor[n])?.[0]
    return t ? PRESSAGIO.senhor[t] : undefined
  }
  /** mods que podem nascer na base com o nível de item, sem as famílias que o item já tem */
  possiveis(b: BaseCraft, ilvl: number, lado?: Lado, familias: ReadonlySet<string> = new Set()): ModCraft[] {
    return this.dados.mods.filter((m) => m.l <= ilvl && (!lado || m.g === lado) && this.nasce(m, b) && !m.f.some((f) => familias.has(f)))
  }
  /** o que a essência ou liga põe na base. Mais de um = o jogo escolhe */
  resultado(e: EssenciaCraft, b: BaseCraft): { mods: ModCraft[]; partes?: number[] } {
    const d = e.da.find((x) => x.c.includes(b.c) && (!x.b || x.b === b.n[0]))
    if (!d) return { mods: [] }
    let ids = d.m.map((id, i) => ({ m: this.porId.get(id)!, w: d.w?.[i] }))
    // lista de defesas: só vale a que nasce na base (armadura, evasão ou escudo)
    if (ids.length > 1) { const n = ids.filter((x) => this.nasce(x.m, b)); if (n.length) ids = n }
    return { mods: ids.map((x) => x.m), partes: ids.every((x) => x.w) ? ids.map((x) => x.w!) : undefined }
  }
  /** o mod serve para o desejado? mesmo tipo, tier igual ou melhor */
  serve(m: ModCraft, desejado: ModCraft): boolean { return m.id === desejado.id || (!m.o === !desejado.o && tipoDoMod(m) === tipoDoMod(desejado) && m.l >= desejado.l) }
  /** essências e ligas que garantem (só um resultado possível) o mod desejado na base */
  garantem(desejado: ModCraft, b: BaseCraft): EssenciaCraft[] {
    return this.dados.essencias.filter((e) => { const r = this.resultado(e, b).mods; return r.length === 1 && this.serve(r[0]!, desejado) })
  }
  /** opções de mod para a tela: tipos que nascem na base (ou só vêm de essência), com os tiers do maior para o menor */
  opcoes(nomeBase: string, ilvl: number): { tipo: string; lado: Lado; soEssencia: boolean; soOsso?: boolean; tiers: ModCraft[] }[] {
    const b = this.base(nomeBase)
    if (!b) return []
    const g = new Map<string, { tipo: string; lado: Lado; soEssencia: boolean; soOsso?: boolean; tiers: ModCraft[] }>()
    const add = (m: ModCraft, so: boolean) => {
      const k = tipoDoMod(m) + (m.o ? '|osso' : '')
      const x = g.get(k)
      if (!x) g.set(k, { tipo: k, lado: m.g, soEssencia: so, ...(m.o ? { soOsso: true } : {}), tiers: [m] })
      else if (!x.tiers.includes(m)) x.tiers.push(m)
    }
    for (const m of this.possiveis(b, ilvl)) add(m, false)
    for (const e of this.dados.essencias) { const r = this.resultado(e, b).mods; if (r.length === 1) add(r[0]!, !this.nasce(r[0]!, b)) }
    for (const m of this.dados.mods) if (m.o && this.ossosDe(m, b, ilvl).length) add(m, false)
    for (const x of g.values()) x.tiers.sort((a, c) => c.l - a.l)
    return [...g.values()].sort((a, c) => a.lado.localeCompare(c.lado) || a.tiers[0]!.t[0]!.localeCompare(c.tiers[0]!.t[0]!))
  }
  /** por que o alvo não dá (vazio = dá) */
  problemas(a: AlvoCraft): string[] {
    const b = this.base(a.base)
    if (!b) return [`base "${a.base}" fora dos dados: sem dado`]
    const out: string[] = []
    const ms = a.mods.map((id) => this.mod(id)).filter((m): m is ModCraft => !!m)
    if (!ms.length && !a.runas?.length) out.push('escolha pelo menos um mod')
    for (const l of ['P', 'S'] as const) if (ms.filter((m) => m.g === l).length > limiteRaro(b)) out.push(`${b.j ? 'uma joia rara' : 'um raro'} tem no máximo ${limiteRaro(b)} ${LADO[l]}s`)
    ms.forEach((m, i) => {
      if (ms.slice(0, i).some((x) => x.f.some((f) => m.f.includes(f)))) out.push(`"${m.t[0]}" é da mesma família de outro mod escolhido: não cabem no mesmo item`)
      if (m.o) { if (!this.ossosDe(m, b, a.ilvl).length) out.push(m.l > a.ilvl ? `"${m.t[0]}" pede item de nível ${m.l} (o seu: ${a.ilvl})` : `nenhum osso põe "${m.t[0]}" em ${b.n[0]}`); return }
      const natural = this.nasce(m, b) && m.l <= a.ilvl
      if (!natural && !this.garantem(m, b).length) out.push(this.nasce(m, b) ? `"${m.t[0]}" pede item de nível ${m.l} (o seu: ${a.ilvl})` : `"${m.t[0]}" não nasce em ${b.n[0]}`)
    })
    if (ms.filter((m) => m.o).length > 1) out.push('mais de um mod profanado: o item com um deles não pode ser profanado de novo')
    const so = ms.filter((m) => !m.o && !(this.nasce(m, b) && m.l <= a.ilvl))
    if (so.length > 1) out.push(`mais de um mod só vem de ${b.j ? 'emoção líquida' : 'essência ou liga'}, e um item só pode ter 1 mod Crafted`)
    return [...out, ...this.problemasRunas(b, a.runas ?? [])]
  }
  runa(id: string): RunaCraft | undefined { return this.dados.runas.find((r) => r.id === id) }
  /** o que a runa faz nesta base: o efeito do tipo geral e o do tipo próprio somam (regra do PoB) */
  efeitoRuna(r: RunaCraft, b: BaseCraft): { t: string[]; b: string[] } | undefined {
    const x = [...new Set(b.r ?? [])].flatMap((k) => (r.em[k] ? [r.em[k]!] : []))
    return x.length ? { t: x.flatMap((e) => e.t), b: x.flatMap((e) => e.b ?? []) } : undefined
  }
  /** runas que entram na base, com o efeito de cada uma nela */
  runasDa(b: BaseCraft): { r: RunaCraft; t: string[]; b: string[] }[] {
    if (!b.e) return []
    return this.dados.runas.flatMap((r) => { const e = this.efeitoRuna(r, b); return e ? [{ r, ...e }] : [] }).sort((x, y) => x.r.k.localeCompare(y.r.k) * -1 || y.r.q - x.r.q || x.r.n[0].localeCompare(y.r.n[0]))
  }
  /** nós da Genesis Tree que ajudam cada mod do alvo. Só aponta: qual mod e qual base nascem continuam na sorte */
  genesis(a: AlvoCraft): { presente: string; mods: { mod: string; nos: NoGenesis[] }[] } | undefined {
    const b = this.base(a.base), presente = b && this.dados.genesis.presente[b.c]
    if (!presente) return undefined
    const mods = a.mods.map((id) => this.mod(id)!).filter((m) => !m.o && this.nasce(m, b)).map((m) => ({ mod: m.t.join(' / '), nos: this.dados.genesis.nos.filter((n) => n.c === b.c && doTipo(m, n.q) && (!n.l || n.l <= m.l)) })).filter((x) => x.nos.length)
    return mods.length ? { presente, mods } : undefined
  }
  problemasRunas(b: BaseCraft, ids: string[]): string[] {
    if (!ids.length) return []
    if (!b.e) return [`${b.n[0]} não tem encaixe de runa`]
    const out: string[] = []
    if (ids.length > b.e) out.push(`${b.n[0]} tem no máximo ${b.e} encaixes`)
    const usos = new Map<string, { n: number; l: number; nome: string }>()
    for (const id of ids) {
      const r = this.runa(id)
      if (!r) { out.push('runa fora dos dados: sem dado'); continue }
      if (!this.efeitoRuna(r, b)) out.push(`${r.n[0]} não tem efeito em ${b.n[0]}`)
      if (!r.l) continue
      const k = r.lt ?? r.id
      const u = usos.get(k) ?? { n: 0, l: r.l, nome: r.lt ?? r.n[0] }
      u.n++
      usos.set(k, u)
    }
    for (const u of usos.values()) if (u.n > u.l) out.push(`limite de ${u.l} para ${u.nome}`)
    return [...new Set(out)]
  }
  /** a versão da moeda que ainda pode dar os mods que faltam (o nível mínimo não pode passar do nível deles nem do item) */
  moeda(tipo: 'transmutacao' | 'aumento' | 'regal' | 'exalted' | 'chaos', nivel: NivelMoeda, ilvl: number): { id: string; nome: string; min: number } {
    for (let n = nivel; n >= 0; n--) {
      const id = MOEDA[tipo][n]!
      const min = this.dados.minimo[id] ?? 0
      if (min <= ilvl) return { id, nome: NOMES[id]!, min }
    }
    return { id: MOEDA[tipo][0], nome: NOMES[MOEDA[tipo][0]]!, min: 0 }
  }
  /** contagem de tipos de mod que podem vir (não é chance: o jogo não publica a frequência de cada um) */
  contar(b: BaseCraft, ilvl: number, lado: Lado | undefined, familias: ReadonlySet<string>): number {
    return new Set(this.possiveis(b, ilvl, lado, familias).map(tipoDoMod)).size
  }
}

// ---- Caminhos e custo

/** preço de 1 unidade em exalted, pelo nome em inglês; undefined = sem negócio na hora */
export type PrecoEx = (nomeEn: string) => number | undefined
export interface PassoCaminho { nome: string; vezes: number; preco?: number; porque: string }
export interface CaminhoCraft {
  garantida?: string
  titulo: string
  /** quantos mods ao acaso ainda cabem no raro depois dos passos certos */
  livres: number
  /** passos que acontecem uma vez e fazem o que dizem */
  certos: PassoCaminho[]
  /** soma dos certos; undefined = falta preço de algum */
  custoCerto?: number
  /** troca de um mod errado com o item cheio: Chaos Orb (tira 1 e põe 1) ou Annulment + Exalted, em exalted; vazio = sem preço */
  trocas: { nome: string; custo: number }[]
  /** o que sobra para a sorte, um por mod desejado */
  sorte: { mod: string; texto: string; lado: Lado; moeda: PassoCaminho; /** tipos de mod que podem vir sem presságio (os dois lados) */ tipos: number
    /** opcional: o presságio que prende o lado, o custo de um uso com ele e quantos tipos sobram */ pressagio: PassoCaminho; custoCom?: number; tiposCom: number }[]
  /** mod profanado: o osso (1 uso por item), e os presságios que ajudam */
  osso?: { mod: string; texto: string; osso: PassoCaminho; pressagios: PassoCaminho[]; /** tipos de mod profanado que esta base aceita deste lado */ tipos: number }
  semPreco: string[]
}

const somar = (p: PassoCaminho[]): number | undefined => (p.every((x) => x.preco !== undefined) ? p.reduce((a, x) => a + x.preco! * x.vezes, 0) : undefined)

export function caminhos(c: Craft, a: AlvoCraft, nivel: NivelMoeda, preco: PrecoEx): CaminhoCraft[] {
  const b = c.base(a.base)
  if (!b || !a.mods.length || c.problemas(a).length) return []
  const todos = a.mods.map((id) => c.mod(id)!)
  const desejados = todos.filter((m) => !m.o)
  const passo = (nome: string, porque: string): PassoCaminho => ({ nome, vezes: 1, preco: preco(nome), porque })
  const natural = (m: ModCraft) => c.nasce(m, b) && m.l <= a.ilvl
  const profanado = todos.find((m) => m.o)
  const osso = profanado ? (() => {
    const m = profanado
    const op = c.ossosDe(m, b, a.ilvl).map((o) => passo(o.n[0], 'põe 1 mod profanado, revelado no Well of Souls; 1 por item'))
    const melhor = op.sort((x, y) => (x.preco ?? Infinity) - (y.preco ?? Infinity))[0]!
    const senhor = c.pressagioSenhor(m, b)
    return {
      mod: m.id, texto: m.t.join(' / '), osso: melhor, tipos: c.opcoes(b.n[0], a.ilvl).filter((o) => o.soOsso && o.lado === m.g).length,
      pressagios: [passo(PRESSAGIO.profanar[m.g], `garante que o mod seja ${LADO[m.g]}`), ...(senhor ? [passo(senhor, 'garante um mod do senhor do Abyss certo, ao acaso entre os dele')] : [])]
    }
  })() : undefined
  const montar = (e: EssenciaCraft | undefined, ganho: ModCraft | undefined): CaminhoCraft => {
    const certos: PassoCaminho[] = [passo(c.moeda('transmutacao', 0, a.ilvl).nome, 'o item normal vira mágico com 1 mod ao acaso')]
    if (e?.tipo === 'magico') certos.push(passo(e.n[0], `vira raro com o mod garantido: ${ganho!.t.join(' / ')}`))
    else {
      certos.push(passo(c.moeda('regal', 0, a.ilvl).nome, 'vira raro com mais 1 mod ao acaso'))
      if (e) certos.push(passo(e.n[0], `tira 1 mod ao acaso e põe o garantido: ${ganho!.t.join(' / ')}. Feito antes dos outros, não há mod bom para perder`))
    }
    const familias = new Set(ganho?.f ?? [])
    const sorte = desejados.filter((m) => !ganho || !c.serve(ganho, m)).map((m) => {
      const moeda = passo(c.moeda('exalted', nivelDe(c, 'exalted', nivel, [m]), a.ilvl).nome, 'põe 1 mod ao acaso')
      const pressagio = passo(PRESSAGIO.exaltar[m.g], `garante que o mod seja ${LADO[m.g]}`)
      return { mod: m.id, texto: m.t.join(' / '), lado: m.g, moeda, tipos: c.contar(b, a.ilvl, undefined, familias), pressagio, custoCom: somar([moeda, pressagio]), tiposCom: c.contar(b, a.ilvl, m.g, familias) }
    })
    const chaos = preco('Chaos Orb'), anular = preco('Orb of Annulment'), ex = preco('Exalted Orb')
    const trocas = [...(chaos !== undefined ? [{ nome: 'trocar com Chaos Orb', custo: chaos }] : []), ...(anular !== undefined && ex !== undefined ? [{ nome: 'Annulment + Exalted', custo: anular + ex }] : [])]
    return {
      garantida: e?.id, titulo: e ? e.n[0] : b.j ? 'Sem emoção líquida' : 'Sem essência', livres: 2 * limiteRaro(b) - 2 - (osso ? 1 : 0), ...(osso ? { osso } : {}), certos, custoCerto: somar(certos), trocas, sorte,
      semPreco: [...new Set([...certos, ...(osso ? [osso.osso, ...osso.pressagios] : []), ...sorte.flatMap((s) => [s.moeda, s.pressagio])].filter((p) => p.preco === undefined).map((p) => p.nome))]
    }
  }
  const out: CaminhoCraft[] = []
  if (desejados.every(natural)) out.push(montar(undefined, undefined))
  const vistas = new Set<string>()
  for (const m of desejados) for (const e of c.garantem(m, b)) {
    if (vistas.has(e.id)) continue
    vistas.add(e.id)
    // os outros mods têm de poder nascer
    if (!desejados.every((x) => x === m || natural(x))) continue
    out.push(montar(e, c.resultado(e, b).mods[0]!))
  }
  return out.sort((x, y) => x.sorte.length - y.sorte.length || (x.custoCerto ?? Infinity) - (y.custoCerto ?? Infinity))
}

/** Runas do alvo: preço de cada uma e dos encaixes. Valem o mesmo no item craftado e no comprado, por isso ficam fora do veredito. */
export function custoRunas(c: Craft, a: AlvoCraft, preco: PrecoEx): { linhas: PassoCaminho[]; total?: number } | undefined {
  if (!a.runas?.length) return undefined
  const n = new Map<string, number>()
  for (const id of a.runas) n.set(id, (n.get(id) ?? 0) + 1)
  const linhas: PassoCaminho[] = [...n].map(([id, vezes]) => { const r = c.runa(id)!; return { nome: r.n[0], vezes, preco: preco(r.n[0]), porque: (c.efeitoRuna(r, c.base(a.base)!)?.t ?? []).join(' / ') } })
  return { linhas, total: somar(linhas) }
}

export interface Comparacao {
  veredito: 'craft' | 'comprar' | 'depende' | 'sem-dado'
  texto: string
  /** teto de tentativas (1 mod ao acaso cada) que cabem no preço pronto, para todos os mods que faltam */
  usos?: number
  /** por mod: usos com o presságio do lado, deixando 1 uso simples para cada um dos outros */
  usosCom?: { mod: string; n: number }[]
}
export const numEx = (v: number): string => v.toLocaleString('pt-BR', { maximumFractionDigits: v >= 100 ? 0 : v >= 10 ? 1 : v >= 0.1 ? 2 : 4 })

/** Craft ou trade: pronto = preço do item pronto e base = preço da base vazia, em exalted. */
export function comparar(k: CaminhoCraft, pronto?: number, base?: number): Comparacao {
  if (pronto === undefined) return { veredito: 'sem-dado', texto: 'sem o preço do item pronto' }
  if (k.custoCerto === undefined) return { veredito: 'sem-dado', texto: `sem preço de ${k.semPreco.join(', ')} no câmbio da última hora` }
  if (k.osso && k.osso.osso.preco === undefined) return { veredito: 'sem-dado', texto: `sem preço de ${k.osso.osso.nome} no câmbio da última hora` }
  const certo = k.custoCerto + (base ?? 0) + (k.osso?.osso.preco ?? 0)
  const semBase = base === undefined ? ', sem contar a base' : ''
  if (certo >= pronto) return { veredito: 'comprar', texto: `Compre pronto: só os passos certos já custam ${numEx(certo)} ex${semBase}, e o item pronto sai por ${numEx(pronto)} ex.` }
  if (k.osso && !k.sorte.length) {
    const itens = Math.floor(pronto / certo + 1e-9)
    return { veredito: 'depende', usos: itens, texto: `Depende da sorte: cada item custa ${numEx(certo)} ex${semBase} com 1 osso, e dá 1 chance do mod profanado. O craft só sai mais barato se ele vier em até ${itens} item(ns). A chance é sem dado.` }
  }
  if (!k.sorte.length) return { veredito: 'craft', texto: `O craft sai mais barato: ${numEx(certo)} ex${semBase}, contra ${numEx(pronto)} ex do item pronto. Todos os passos são garantidos.` }
  if (k.sorte.some((s) => s.moeda.preco === undefined)) return { veredito: 'sem-dado', texto: `sem preço de ${k.semPreco.join(', ')} no câmbio da última hora` }
  const sobra = pronto - certo
  const minimo = k.sorte.reduce((t, s) => t + s.moeda.preco!, 0)
  if (minimo > sobra) return { veredito: 'comprar', texto: `Compre pronto: os passos certos custam ${numEx(certo)} ex${semBase} e o que sobra até ${numEx(pronto)} ex não paga nem 1 uso por mod que falta. Só compensaria se eles já viessem nos primeiros passos.` }
  // teto de tentativas: depois dos passos certos o raro tem 2 mods, então cabem 4 Exalted (2 na joia); daí em diante, a mais barata entre
  // trocar um mod e recomeçar do zero. É um teto: a troca ao acaso também pode levar um mod bom.
  const ex = Math.min(...k.sorte.map((s) => s.moeda.preco!))
  const LIVRES = k.livres
  const extra = [...k.trocas, { nome: 'recomeçar com outra base', custo: (certo + LIVRES * ex) / LIVRES }].reduce((a, b) => (b.custo < a.custo ? b : a))
  const usos = sobra <= LIVRES * ex ? Math.floor(sobra / ex + 1e-9) : LIVRES + Math.floor((sobra - LIVRES * ex) / extra.custo + 1e-9)
  const usosCom = k.sorte.filter((s) => s.custoCom !== undefined).map((s) => ({ mod: s.mod, n: Math.max(0, Math.floor((sobra - (minimo - s.moeda.preco!)) / s.custoCom! + 1e-9)) }))
  return {
    veredito: 'depende', usos, usosCom,
    texto: `Depende da sorte: sobram ${numEx(sobra)} ex depois dos passos certos${semBase}. O craft só sai mais barato se ${k.sorte.length > 1 ? `os ${k.sorte.length} mods que faltam vierem` : 'o mod que falta vier'} em até ${usos.toLocaleString('pt-BR')} tentativa(s)${usos > LIVRES ? ` (${LIVRES} de ${k.sorte[0]!.moeda.nome} no mesmo item; depois, ${extra.nome}, a ${numEx(extra.custo)} ex cada)` : ` de ${k.sorte[0]!.moeda.nome}`}.${k.osso ? ' E o mod profanado precisa vir no osso: cabe 1 por item.' : ''} A chance é sem dado.`
  }
}

/** preço em exalted pela tabela do câmbio oficial: par direto; sem ele, pelo divine ou chaos × a taxa deles em exalted */
export function precoEmEx(t: CambioTabela | undefined): PrecoEx {
  const porNome = new Map((t?.itens ?? []).map((p) => [p.nomeEn, p]))
  const taxa = (r: 'divine' | 'chaos') => porNome.get(r === 'divine' ? 'Divine Orb' : 'Chaos Orb')?.taxas.exalted?.media
  return (nome) => {
    if (nome === 'Exalted Orb') return t ? 1 : undefined
    const x = porNome.get(nome)?.taxas
    if (x?.exalted) return x.exalted.media
    for (const r of ['divine', 'chaos'] as const) { const k = taxa(r); if (x?.[r] && k) return x[r]!.media * k }
    return undefined
  }
}
const MOEDA_TRADE: Record<string, string> = { exalted: 'Exalted Orb', divine: 'Divine Orb', chaos: 'Chaos Orb' }
/** o anúncio mais barato em exalted; pedido em outra moeda fica fora (sem conversão) */
export function maisBarato(a: Anuncio[], preco: PrecoEx): number | undefined {
  const v = a.map((x) => { const m = x.moeda ? MOEDA_TRADE[x.moeda] : undefined; const p = m ? preco(m) : undefined; return x.valor && p ? x.valor * p : undefined }).filter((x): x is number => x !== undefined)
  return v.length ? Math.min(...v) : undefined
}

/** menor valor que a linha do tier pode ter; undefined = a linha não tem número, ou é redução */
function minimoDaLinha(linha: string): number | undefined {
  if (/reduced|less/.test(linha)) return undefined
  const n = String.raw`(?:\((-?[\d.]+)-[\d.]+\)|(\d+(?:\.\d+)?))`
  // "Adds (2-3) to (4-5)", "(2-3) to (4-5) Physical Thorns damage": o trade usa a média dos dois números
  const dois = new RegExp(`${n} to ${n}`).exec(linha)
  if (dois) return (Number(dois[1] ?? dois[2]) + Number(dois[3] ?? dois[4])) / 2
  const faixa = /\((-?[\d.]+)-/.exec(linha)
  if (faixa) return Number(faixa[1])
  // número fixo ("+3 to Level of all Spell Skills"): só quando é o único da linha
  const fixos = linha.match(/\d+(?:\.\d+)?/g) ?? []
  return fixos.length === 1 ? Number(fixos[0]) : undefined
}

/** busca do item pronto: raro da mesma base com cada mod do alvo no mínimo do tier pedido. `textos`: id do trade -> texto */
export function filtrosPronto(c: Craft, a: AlvoCraft, textos: ReadonlyMap<string, string>): { filtros: FiltroTrade[]; fora: string[] } {
  const filtros: FiltroTrade[] = [], fora: string[] = []
  for (const id of a.mods) for (const [h, linha] of c.mod(id)?.h ?? []) {
    const ids = [...(c.mod(id)!.o ? [`desecrated.stat_${h}`] : []), `explicit.stat_${h}`, `crafted.stat_${h}`].filter((i) => textos.has(i))
    if (!ids.length) { fora.push(linha); continue }
    // sem "#" no texto do trade o mod não tem valor para filtrar
    const min = textos.get(ids[0]!)!.includes('#') ? minimoDaLinha(linha) : undefined
    filtros.push({ id: ids[0]!, texto: linha, ...(min !== undefined && min > 0 ? { min } : {}) })
  }
  return { filtros, fora }
}

// ---- Leitura do item (Ctrl+Alt+C) e próximo passo

export interface ModNoItem { lado: Lado; nome: string; texto: string[]; mod?: ModCraft; fixo: boolean; criado: boolean; profanado: boolean }
export interface EstadoItem {
  raridade: 'NORMAL' | 'MAGIC' | 'RARE' | 'UNIQUE'
  base?: BaseCraft
  ilvl?: number
  mods: ModNoItem[]
  /** a cópia trouxe os cabeçalhos dos mods (Ctrl+Alt+C) */
  avancado: boolean
  /** corrompido, santificado ou espelhado: as moedas não mexem mais */
  travado?: string
  /** o item muda o limite de prefixos ou sufixos */
  limiteMudado: boolean
  /** encaixes de runa que a cópia mostra */
  encaixes: number
  /** linhas dadas pelas runas encaixadas (já somadas pelo jogo) */
  runas: string[]
}

const RAR: Record<string, EstadoItem['raridade']> = { Normal: 'NORMAL', Magic: 'MAGIC', Rare: 'RARE', Unique: 'UNIQUE', 'Mágico': 'MAGIC', Raro: 'RARE', 'Único': 'UNIQUE' }
const faixas = (s: string): string[] => [...s.matchAll(/\((-?\d+(?:[.,]\d+)?)-(-?\d+(?:[.,]\d+)?)\)/g)].map((m) => `${m[1]}-${m[2]}`.replace(/,/g, '.'))

export function lerItem(c: Craft, texto: string): EstadoItem | undefined {
  const linhas = texto.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim())
  const ir = linhas.findIndex((l) => /^(?:Rarity|Raridade): /.test(l))
  const raridade = ir >= 0 ? RAR[linhas[ir]!.replace(/^[^:]+: /, '')] : undefined
  if (!raridade) return undefined
  const primeira = linhas.findIndex((l, i) => i > ir && /^-{8}/.test(l))
  let nomes = linhas.slice(ir + 1, primeira < 0 ? undefined : primeira).filter((l) => l && !/^(?:You cannot use|Você não pode usar)/.test(l))
  if (!nomes.length) { const r = linhas.slice(primeira + 1); nomes = r.slice(0, r.findIndex((l) => /^-{8}/.test(l))).filter(Boolean) }
  const ultimo = nomes[nomes.length - 1] ?? ''
  // "Superior X" / "X de Qualidade Superior" (ClientStrings do jogo: QualityItem, ExceptionalItem)
  let base = c.base(ultimo) ?? c.base(ultimo.replace(/^(?:Superior|Exceptional) /, '').replace(/ de Qualidade Superior$| Excepciona(?:l|is)$/, ''))
  if (!base && raridade === 'MAGIC') {
    // nome do mágico = prefixo + base + sufixo: a base mais longa que aparece inteira
    const cand = c.dados.bases.flatMap((b) => b.n.filter((n) => n && ` ${ultimo} `.includes(` ${n} `)).map((n) => ({ b, n }))).sort((x, y) => y.n.length - x.n.length)
    base = cand[0]?.b
  }
  const il = linhas.map((l) => /^(?:Item Level|Nível do Item): (\d+)/.exec(l)).find(Boolean)
  const mods: ModNoItem[] = []
  let atual: ModNoItem | undefined
  let avancado = false
  for (const l of linhas) {
    if (l.startsWith('{')) {
      avancado = true
      atual = undefined
      const en = /^\{\s*(.*?)\s*(Prefix|Suffix) Modifier(?:\s*"([^"]*)")?/.exec(l)
      const pt = /^\{\s*(.*?)\s*Modificador\s*(.*?)\s*de (Prefixo|Sufixo)(?:\s*(?!")([^"—(]*?))?\s*(?:"([^"]*)")?/.exec(l)
      if (!en && !pt) continue
      const q = en ? en[1]! : `${pt![1]} ${pt![2]} ${pt![4] ?? ''}`
      atual = {
        lado: (en ? en[2] === 'Prefix' : pt![3] === 'Prefixo') ? 'P' : 'S', nome: (en ? en[3] : pt![5]) ?? '', texto: [],
        fixo: /Fractured|Rompido/i.test(q), criado: /Crafted|Criado|Criou/i.test(q), profanado: /Desecrated|Profanado/i.test(q)
      }
      mods.push(atual)
    } else if (/^-{8}/.test(l)) atual = undefined
    else if (l && atual) atual.texto.push(l)
  }
  for (const m of mods) {
    const nomeOk = c.dados.mods.filter((x) => x.g === m.lado && m.nome && x.n.includes(m.nome))
    const f = faixas(m.texto.join('\n')).join('|')
    const nb = base
    const naBase = nb ? nomeOk.filter((x) => c.nasce(x, nb) || c.ossosDe(x, nb, 100).length > 0) : nomeOk
    for (const lista of [naBase, nomeOk]) {
      // mesmo nome em mais de um mod: decide pela faixa que o jogo mostra; sem um só, fica sem dado
      const igual = lista.filter((x) => faixas(x.t.join('\n')).join('|') === f)
      const ids = igual.length ? igual : lista.length === 1 && !f ? lista : []
      if (new Set(ids.map((x) => tipoDoMod(x) + x.l)).size === 1) { m.mod = ids[0]; break }
    }
  }
  const trava = linhas.find((l) => /^(?:(?:Twice )?Corrupted|Corrompido(?: Duas Vezes)?|Sanctified|Santificado|Mirrored|Espelhado)$/.test(l))
  return {
    raridade, base, ilvl: il ? Number(il[1]) : undefined, mods, avancado, travado: trava,
    limiteMudado: linhas.some((l) => /(?:Prefix|Suffix) Modifiers? allowed/i.test(l)),
    encaixes: (linhas.map((l) => /^(?:Sockets|Encaixes): (.+)$/.exec(l)?.[1]).find(Boolean) ?? '').split(/\s+/).filter((x) => x === 'S').length,
    runas: linhas.flatMap((l) => (/\s\(rune\)$/.test(l) ? [l.replace(/\s\(rune\)$/, '')] : []))
  }
}

const semNumero = (l: string): string => l.replace(/\d+(?:\.\d+)?/g, '#')
const valores = (l: string): number[] => (l.match(/\d+(?:\.\d+)?/g) ?? []).map(Number)
/** As runas do alvo já estão no item? O jogo só mostra a soma dos efeitos: compara linha a linha. undefined = não dá para conferir. */
export function runasPostas(c: Craft, b: BaseCraft, ids: string[], it: EstadoItem): boolean | undefined {
  const soma = new Map<string, number[]>()
  for (const id of ids) for (const l of c.efeitoRuna(c.runa(id)!, b)?.t ?? []) {
    const v = valores(l), k = semNumero(l), a = soma.get(k)
    soma.set(k, a ? a.map((x, i) => x + v[i]!) : v)
  }
  if (!it.runas.length) return false
  if (!soma.size) return undefined
  const tem = new Map(it.runas.map((l) => [semNumero(l), valores(l)]))
  // cópia em português: o texto oficial das runas que o app tem é em inglês
  if (![...tem.keys()].some((k) => c.dados.runas.some((r) => (c.efeitoRuna(r, b)?.t ?? []).some((l) => semNumero(l) === k)))) return undefined
  return [...soma].every(([k, v]) => { const t = tem.get(k); return !!t && v.every((x, i) => (t[i] ?? 0) >= x - 0.05) })
}

export interface ConselhoCraft {
  palavra: string
  tom: 'agora' | 'neutro' | 'pior' | 'futuro'
  linhas: string[]
  /** moeda e presságio do passo (nome em inglês) */
  usar?: string[]
  /** presságio que ajuda mas não é preciso: a pessoa decide se vale o preço */
  opcional?: string
}

/** O próximo passo para o item copiado. Só indica: quem usa a moeda é a pessoa. */
export function proximoPasso(c: Craft, plano: PlanoCraft, it: EstadoItem): ConselhoCraft {
  const nao = (...linhas: string[]): ConselhoCraft => ({ palavra: 'NÃO SERVE', tom: 'pior', linhas })
  const semDado = (...linhas: string[]): ConselhoCraft => ({ palavra: 'SEM DADO', tom: 'neutro', linhas })
  if (it.raridade === 'UNIQUE') return nao('item único não entra neste craft')
  const b = it.base
  if (!b) return semDado('base fora dos dados do jogo que o app tem')
  if (it.raridade !== 'NORMAL' && !it.avancado) return semDado('copie com Ctrl+Alt+C: o app precisa ver prefixos e sufixos')
  const desejados = plano.mods.map((id) => c.mod(id)).filter((m): m is ModCraft => !!m)
  const tem = (d: ModCraft) => it.mods.some((m) => m.mod && c.serve(m.mod, d))
  const faltam = desejados.filter((d) => !tem(d))
  const placar = `${desejados.length - faltam.length} de ${desejados.length} mods do alvo`
  if (!faltam.length && (desejados.length || plano.runas?.length)) return passoRunas(c, plano.runas ?? [], b, it, desejados.length ? `${placar}: pare aqui` : undefined)
  if (it.travado) return nao(`${it.travado}: as moedas não mexem mais neste item`, placar)
  if (it.limiteMudado) return semDado('este item muda o limite de prefixos ou sufixos; o app não calcula esse caso')
  if (it.ilvl === undefined) return semDado('sem o nível do item na cópia')
  const ilvl = it.ilvl
  const ess = c.essencia(plano.garantida)
  const ganhos = ess ? c.resultado(ess, b).mods : []
  const ganho = ganhos.length === 1 ? ganhos[0] : undefined
  const daEss = ganho ? faltam.find((d) => c.serve(ganho, d)) : undefined
  const criado = it.mods.some((m) => m.criado)
  const daOsso = faltam.find((d) => d.o)
  for (const d of faltam) {
    if (d.o) { if (!c.ossosDe(d, b, ilvl).length) return nao(d.l > ilvl ? `${d.t[0]} pede item de nível ${d.l}; este é ${ilvl}` : `nenhum osso põe ${d.t[0]} em ${b.n[0]}`, 'recomece com outra base'); continue }
    if (d === daEss && !criado && (ess!.tipo === 'raro' || it.raridade !== 'RARE')) continue
    if (!c.nasce(d, b)) return nao(`${d.t[0]} não nasce em ${b.n[0]}${d === daEss ? ' e a essência não cabe mais' : ''}`, 'recomece com outra base')
    if (d.l > ilvl) return nao(`${d.t[0]} pede item de nível ${d.l}; este é ${ilvl}`, 'recomece com outra base')
  }
  const naturais = faltam.filter((d) => !d.o).filter((d) => d !== daEss || criado || (ess!.tipo === 'magico' && it.raridade === 'RARE'))
  const desejado = (m: ModNoItem) => !!m.mod && desejados.some((d) => c.serve(m.mod!, d))
  const desconhecidos = it.mods.filter((m) => !m.mod)
  const avisos = desconhecidos.map((m) => `mod não reconhecido: ${m.nome || m.texto[0] || '?'}`)
  const familias = new Set(it.mods.flatMap((m) => m.mod?.f ?? []))
  /** mod do item que é da mesma família do desejado: enquanto estiver lá, o desejado não vem */
  const trava = (d: ModCraft) => it.mods.find((m) => !desejado(m) && m.mod?.f.some((f) => d.f.includes(f)))
  const conta = (l: Lado) => it.mods.filter((m) => m.lado === l).length
  const usar = (nomes: string[], ...linhas: string[]): ConselhoCraft => ({ palavra: `USE ${nomes[0]!.toUpperCase()}`, tom: 'agora', usar: nomes, linhas: [...(nomes[1] ? [`com ${nomes[1]} ativo no inventário`] : []), ...linhas, placar, ...avisos] })
  const contagem = (l: Lado | undefined): string => {
    const n = c.contar(b, ilvl, l, familias)
    return `${n} tipos de ${l ? LADO[l] : 'mod'} podem vir; a chance de cada um é sem dado`
  }
  const nv = nivelDe(c, 'exalted', plano.nivel, naturais)

  if (it.raridade === 'NORMAL') {
    const m = c.moeda('transmutacao', nivelDe(c, 'transmutacao', plano.nivel, naturais), ilvl)
    return usar([m.nome], 'vira mágico com 1 mod ao acaso')
  }

  if (it.raridade === 'MAGIC') {
    if (ess?.tipo === 'magico' && daEss) {
      const t = trava(daEss)
      if (t) return usar([NOMES[MOEDA.anular]!], `"${t.nome}" é da mesma família do mod da essência`, it.mods.length > 1 ? 'tira 1 dos 2 mods ao acaso' : 'é o único mod: sai com certeza')
      return usar([ess.n[0]], `vira raro com ${ganho!.t.join(' / ')} garantido`)
    }
    for (const l of ['P', 'S'] as const) {
      const quer = naturais.filter((d) => d.g === l && !trava(d))
      // com o outro lado cheio, o Augmentation só pode pôr neste
      if (it.mods.length === 1 && conta(l) === 0 && quer.length) {
        return usar([c.moeda('aumento', nivelDe(c, 'aumento', plano.nivel, quer), ilvl).nome], `só cabe ${LADO[l]}, e falta ${quer.map((q) => q.t[0]).join(' ou ')}`, contagem(l))
      }
    }
    return usar([c.moeda('regal', nivelDe(c, 'regal', plano.nivel, naturais), ilvl).nome], 'vira raro com mais 1 mod ao acaso')
  }

  // raro
  const max = limiteRaro(b)
  const saem = (l?: Lado) => it.mods.filter((m) => !m.fixo && (!l || m.lado === l))
  /** como tirar 1 mod do lado l (ou o que trava): só o que é certo; senão mostra o risco */
  const tirar = (l: Lado, motivo: string, alvo?: ModNoItem): ConselhoCraft => {
    const doLado = saem(l)
    const ruins = doLado.filter((m) => !desejado(m))
    if (!ruins.length) return nao(motivo, `nenhum ${LADO[l]} pode sair sem perder o que você quer`, 'recomece com outra base')
    const certoDe = (r: ModNoItem[]) => r.length > 0 && r.every((m) => (alvo ? m === alvo : !desejado(m)))
    if (certoDe(saem()) && saem().every((m) => m.lado === l)) return usar([NOMES[MOEDA.anular]!], motivo, 'só pode sair mod que você não quer')
    if (certoDe(doLado)) return usar([NOMES[MOEDA.anular]!, PRESSAGIO.anular[l]], motivo, `só sai ${LADO[l]}, e nenhum deles é do seu alvo`)
    // Whittling: o Chaos tira o mod de menor nível, sem sorte. Só vale com todos os níveis conhecidos e um só menor.
    if (!desconhecidos.length && !it.mods.some((m) => m.fixo)) {
      const men = Math.min(...it.mods.map((m) => m.mod!.l))
      const menores = it.mods.filter((m) => m.mod!.l === men)
      if (menores.length === 1 && certoDe(menores) && menores[0]!.lado === l) {
        return usar([c.moeda('chaos', nivelDe(c, 'chaos', plano.nivel, naturais), ilvl).nome, PRESSAGIO.menor], motivo, `sai com certeza "${menores[0]!.nome}", o mod de menor nível, e entra 1 ao acaso`)
      }
    }
    const bons = doLado.filter(desejado).length
    const r = usar([NOMES[MOEDA.anular]!, PRESSAGIO.anular[l]], motivo, bons ? `RISCO: ${bons} dos ${doLado.length} ${LADO[l]}s que podem sair são do seu alvo` : `${doLado.length} ${LADO[l]}s podem sair, não só o que atrapalha`)
    return { ...r, tom: bons ? 'pior' : 'agora' }
  }

  if (ess?.tipo === 'raro' && daEss && !criado) {
    const t = trava(daEss)
    if (t) return tirar(t.lado, `"${t.nome}" é da mesma família do mod garantido`, t)
    const lg = ganho!.g
    // depois da troca o lado do mod garantido precisa ter espaço
    const op: { pres?: string; r: ModNoItem[]; lado?: Lado }[] = [{ r: saem() }, ...(ess.emocao ? [] : [{ pres: PRESSAGIO.cristalizar[lg], r: saem(lg), lado: lg }, { pres: PRESSAGIO.cristalizar[outro(lg)], r: saem(outro(lg)), lado: outro(lg) }])]
    const validas = op.filter((o) => o.r.length > 0 && (conta(lg) < max || o.r.every((m) => m.lado === lg)))
    const risco = (o: { r: ModNoItem[] }) => o.r.filter(desejado).length / o.r.length
    const melhor = validas.sort((x, y) => risco(x) - risco(y))[0]
    if (!melhor) return nao(`o ${LADO[lg]} do mod garantido não tem lugar neste item`, 'recomece com outra base')
    const bons = melhor.r.filter(desejado).length
    const r = usar([ess.n[0], ...(melhor.pres ? [melhor.pres] : [])], `põe ${ganho!.t.join(' / ')} garantido`, bons ? `RISCO: ${bons} dos ${melhor.r.length} mods que podem sair são do seu alvo` : 'o mod que sai não é do seu alvo')
    return { ...r, tom: bons ? 'pior' : 'agora' }
  }
  if (daOsso) {
    const d = daOsso
    const feito = it.mods.find((m) => m.profanado)
    // só dá para profanar uma vez: o errado sai com Annulment e Omen of Light
    if (feito && !feito.mod) return semDado('o item já está profanado e o app não reconheceu o mod', 'se ainda não revelou, revele no Well of Souls e copie de novo', placar)
    if (feito) return usar([NOMES[MOEDA.anular]!, PRESSAGIO.luz], `veio "${feito.mod!.t[0]}", não ${d.t[0]}`, 'com o presságio, sai só o mod profanado; depois use outro osso')
    const t = trava(d)
    if (t) return t.fixo ? nao(`"${t.nome}" está fixo (Fractured) e é da mesma família de ${d.t[0]}`, 'recomece com outra base') : tirar(t.lado, `"${t.nome}" impede ${d.t[0]} (mesma família)`, t)
    if (conta(d.g) >= max) return tirar(d.g, `os ${max} ${LADO[d.g]}s estão cheios e falta ${d.t[0]}`)
    const senhor = c.pressagioSenhor(d, b)
    const pres = conta(outro(d.g)) < max ? PRESSAGIO.profanar[d.g] : undefined
    const r = usar([c.ossosDe(d, b, ilvl)[0]!.n[0]], `tenta ${d.t[0]}; revele no Well of Souls`, 'o que aparece para escolher é sem dado', ...(pres ? [`opcional: com ${pres}, só vem ${LADO[d.g]}`] : []), ...(senhor ? [`opcional: ${senhor} garante um mod do senhor certo`] : []))
    return pres ? { ...r, opcional: pres } : r
  }
  const livres = naturais.filter((d) => !trava(d) && conta(d.g) < max)
  if (livres.length) {
    const lados = new Set(livres.map((d) => d.g))
    const l = lados.size === 1 ? [...lados][0]! : undefined
    const m = c.moeda('exalted', nv, ilvl)
    const pres = l && conta(outro(l)) < max ? PRESSAGIO.exaltar[l] : undefined
    const r = usar([m.nome], `falta ${livres.map((d) => d.t[0]).join(' ou ')}`, contagem(pres ? undefined : l), ...(pres ? [`opcional: com ${pres}, só vem ${LADO[l!]} (${c.contar(b, ilvl, l, familias)} tipos)`] : []), ...(m.min ? [`vem mod de nível ${m.min} ou mais (fora os tipos que só têm nível menor)`] : []))
    return pres ? { ...r, opcional: pres } : r
  }
  const d = naturais[0]!
  const t = trava(d)
  return t ? (t.fixo ? nao(`"${t.nome}" está fixo (Fractured) e é da mesma família de ${d.t[0]}`, 'recomece com outra base') : tirar(t.lado, `"${t.nome}" impede ${d.t[0]} (mesma família)`, t))
    : tirar(d.g, `os ${max} ${LADO[d.g]}s estão cheios e falta ${d.t[0]}`)
}

/** depois dos mods: abre os encaixes que faltam e põe as runas do alvo */
function passoRunas(c: Craft, ids: string[], b: BaseCraft, it: EstadoItem, pronto?: string): ConselhoCraft {
  const ok = pronto ? [pronto] : []
  if (!ids.length) return { palavra: 'PRONTO', tom: 'agora', linhas: ok }
  const postas = runasPostas(c, b, ids, it)
  if (postas) return { palavra: 'PRONTO', tom: 'agora', linhas: [...ok, 'as runas do alvo já estão no item'] }
  const rs = ids.map((id) => c.runa(id)!)
  if (it.encaixes < ids.length) {
    const falta = `${it.encaixes} de ${ids.length} encaixes`
    if (it.travado) return { palavra: 'NÃO SERVE', tom: 'pior', linhas: [...ok, `${it.travado}: ${falta}, e a moeda de encaixe não funciona mais neste item`] }
    return { palavra: `USE ${ARTIFICE.toUpperCase()}`, tom: 'agora', usar: [ARTIFICE], linhas: [...ok, `abre mais 1 encaixe (${falta})`, 'até quantos ela abre nesta base: sem dado; se o jogo recusar, o item já está no máximo'] }
  }
  const naoEntra = it.travado ? rs.filter((r) => !r.cor) : []
  if (naoEntra.length) return { palavra: 'NÃO SERVE', tom: 'pior', linhas: [...ok, `${naoEntra.map((r) => r.n[0]).join(', ')} não entra em item corrompido ou santificado`] }
  const presas = [...new Set(rs.filter((r) => r.presa).map((r) => r.n[0]))]
  const linhas = [...ok, `encaixe: ${[...new Set(rs.map((r) => r.n[0]))].map((n) => { const q = rs.filter((r) => r.n[0] === n).length; return q > 1 ? `${q}× ${n}` : n }).join(', ')}`]
  if (postas === undefined) linhas.push('se já encaixou, ignore: o app só confere o efeito das runas na cópia em inglês')
  else if (it.runas.length) linhas.push('a runa nova toma o lugar da que estiver no encaixe')
  if (presas.length) linhas.push(`${presas.join(', ')} não sai mais nem pode ser trocada`)
  return { palavra: 'ENCAIXE AS RUNAS', tom: 'agora', usar: rs.map((r) => r.n[0]), linhas }
}

/** maior versão da moeda até a escolhida cujo nível mínimo não corta nenhum tier que serve */
function nivelDe(c: Craft, tipo: 'transmutacao' | 'aumento' | 'regal' | 'exalted' | 'chaos', nivel: NivelMoeda, mods: ModCraft[]): NivelMoeda {
  if (!mods.length) return 0
  const teto = Math.min(...mods.map((m) => m.l))
  for (let n = nivel; n > 0; n--) if ((c.dados.minimo[MOEDA[tipo][n]!] ?? 0) <= teto) return n as NivelMoeda
  return 0
}
