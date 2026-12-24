// Leitor do texto do Ctrl+C do PoE2 (cliente em português ou em inglês) -> texto de item no formato do Path of Building.
// O formato aqui segue SÓ o que apareceu nas amostras reais (tests/fixtures/ctrlc-ptbr, copiadas pelo Leandro em
// 08/12/2026, modo avançado Ctrl+Alt+C). O que não aparece nas amostras não é suposto: vira aviso.

import type { ModDictionary } from './modDictionary'

export type Rarity = 'NORMAL' | 'MAGIC' | 'RARE' | 'UNIQUE'

/** Nomes de base pt-BR -> inglês (vêm da lista de itens do trade oficial). */
export interface BaseResolver {
  /** nome exato da base em português -> nome em inglês */
  exact(ptName: string): string | undefined
  /** para itens mágicos: acha a base dentro do nome completo ("Frasco de Vida Gigantesco Vertiginoso do Médico") */
  findIn(ptFullName: string): { pt: string; en?: string } | undefined
  /** base pt sem par certo -> bases en possíveis (o trecho da lista do trade onde ela está) */
  candidates(ptName: string): string[]
}

export interface ParsedLine {
  /** texto como veio do jogo, no idioma do cliente (sem faixas e marcas); o nome do campo é da época só pt-BR */
  pt: string
  en?: string
  status: 'traduzida' | 'sem-traducao' | 'ambigua'
  candidates?: string[]
  kind: 'implicit' | 'explicit' | 'rune' | 'corruption'
}

export interface ParsedItem {
  /** idioma do cliente que copiou o texto */
  lang?: 'pt' | 'en'
  itemClass?: string
  rarity?: Rarity
  name?: string
  basePt?: string
  baseEn?: string
  itemLevel?: number
  quality?: number
  sockets?: number
  levelReq?: number
  attrReq: { str?: number; dex?: number; int?: number }
  corrupted: boolean
  /** "Você não pode usar este item." veio no texto */
  cannotUseNotice: boolean
  lines: ParsedLine[]
  /** problemas encontrados; o app mostra todos */
  warnings: string[]
  /** true se o texto copiado é o do modo avançado (Ctrl+Alt+C) */
  advanced: boolean
  /** propriedades que o jogo mostrou (para conferir com o que o PoB calcula) */
  shown: ShownProps
  /** propriedades marcadas "(augmented)": já mexidas por mod/qualidade, não servem para reconhecer a base */
  augmented: (keyof ShownProps)[]
}

export interface ShownProps {
  armour?: number
  energyShield?: number
  spirit?: number
  physMin?: number
  physMax?: number
  attackRate?: number
  critChance?: number
  reloadTime?: number
}

export class CtrlCError extends Error {}

const SEP = /^-{8}\s*$/

/** Rótulos do texto copiado, por idioma do cliente do jogo. */
interface Labels {
  lang: 'pt' | 'en'
  itemClass: string
  rarity: string
  rarities: Record<string, Rarity>
  /** começo do aviso "não pode usar" (o texto inteiro muda entre versões; o começo basta) */
  cannotUse: RegExp
  itemLevel: RegExp
  quality: RegExp
  sockets: RegExp
  requires: string
  reqLevel: RegExp
  attrs: Record<string, 'str' | 'dex' | 'int'>
  corrupted: string
  grantsSkill: string
  header: (h: string) => ParsedLine['kind'] | 'unknown'
  props: [RegExp, (item: ParsedItem, m: RegExpMatchArray) => (keyof ShownProps)[]][]
}

const num = (v: string) => Number(v.replace(',', '.'))
type PropRow = Labels['props'][number]
/** as mesmas propriedades nos dois idiomas; só o rótulo muda */
function propRows(l: { armour: string; es: string; spirit: string; phys: string; aps: string; crit: string; reload: string }): PropRow[] {
  return [
    [new RegExp(`^${l.armour}: (\\d+)`), (i, m) => { i.shown.armour = Number(m[1]); return ['armour'] }],
    [new RegExp(`^${l.es}: (\\d+)`), (i, m) => { i.shown.energyShield = Number(m[1]); return ['energyShield'] }],
    [new RegExp(`^${l.spirit}: (\\d+)`), (i, m) => { i.shown.spirit = Number(m[1]); return ['spirit'] }],
    [new RegExp(`^${l.phys}: (\\d+)-(\\d+)`), (i, m) => { i.shown.physMin = Number(m[1]); i.shown.physMax = Number(m[2]); return ['physMin', 'physMax'] }],
    [new RegExp(`^${l.aps}: (\\d+[.,]\\d+)`), (i, m) => { i.shown.attackRate = num(m[1]!); return ['attackRate'] }],
    [new RegExp(`^${l.crit}: (\\d+[.,]\\d+)%`), (i, m) => { i.shown.critChance = num(m[1]!); return ['critChance'] }],
    [new RegExp(`^${l.reload}: (\\d+[.,]\\d+)`), (i, m) => { i.shown.reloadTime = num(m[1]!); return ['reloadTime'] }]
  ]
}

// Cliente pt-BR: rótulos vistos nas amostras reais (tests/fixtures/ctrlc-ptbr). Destreza ("Des") ainda não apareceu.
const PT: Labels = {
  lang: 'pt',
  itemClass: 'Classe do Item: ',
  rarity: 'Raridade: ',
  rarities: { 'Único': 'UNIQUE', 'Raro': 'RARE', 'Mágico': 'MAGIC', Normal: 'NORMAL' },
  cannotUse: /^Você não pode usar este item/,
  itemLevel: /^Nível do Item: (\d+)/,
  quality: /^Qualidade: \+?(\d+)%/,
  sockets: /^Encaixes: (.+)$/,
  requires: 'Requer: ',
  reqLevel: /^Nível (\d+)$/,
  attrs: { For: 'str', Des: 'dex', Int: 'int' },
  corrupted: 'Corrompido',
  grantsSkill: 'Concede Habilidade: ',
  header: (h) => {
    if (/^\{\s*Modificador Implícito/.test(h)) return 'implicit'
    if (/^\{\s*Modificador (?:de Prefixo|de Sufixo|Único)/.test(h)) return 'explicit'
    if (/^\{\s*Melhoria de Corrupção/.test(h)) return 'corruption'
    return 'unknown'
  },
  props: propRows({ armour: 'Armadura', es: 'Escudo de Energia', spirit: 'Espírito', phys: 'Dano Físico', aps: 'Ataques por Segundo', crit: 'Chance de Golpe Crítico', reload: 'Tempo de Recarregamento' })
}

// Cliente em inglês (padrão desde 17/12/2026). Rótulos tirados dos itens copiados do jogo que o próprio PoB usa nos
// testes dele (spec/System/TestItemParse_spec.lua: "Item Class:", "Requires: Level 59, 33 Str, 81 (unmet) Dex",
// "Critical Hit Chance: 8.70% (augmented)") e do leitor do PoB para o modo avançado ("{ ... Modifier ... }",
// "{ ... Enhancement ... }"). Falta conferir com amostras reais copiadas pelo Leandro (tests/fixtures/ctrlc-en).
const EN: Labels = {
  lang: 'en',
  itemClass: 'Item Class: ',
  rarity: 'Rarity: ',
  rarities: { Unique: 'UNIQUE', Rare: 'RARE', Magic: 'MAGIC', Normal: 'NORMAL' },
  cannotUse: /^You cannot use this item/,
  itemLevel: /^Item Level: (\d+)/,
  quality: /^Quality: \+?(\d+)%/,
  sockets: /^Sockets: (.+)$/,
  requires: 'Requires: ',
  reqLevel: /^Level (\d+)$/,
  attrs: { Str: 'str', Dex: 'dex', Int: 'int' },
  corrupted: 'Corrupted',
  grantsSkill: 'Grants Skill: ',
  header: (h) => {
    if (/^\{\s*Implicit Modifier/.test(h)) return 'implicit'
    if (/^\{\s*(?:Prefix|Suffix|Unique) Modifier/.test(h)) return 'explicit'
    if (/^\{\s*Corruption Enhancement/.test(h)) return 'corruption'
    return 'unknown'
  },
  props: propRows({ armour: 'Armour', es: 'Energy Shield', spirit: 'Spirit', phys: 'Physical Damage', aps: 'Attacks per Second', crit: 'Critical Hit Chance', reload: 'Reload Time' })
}

/** idioma do texto copiado pela primeira linha; undefined = não é item do PoE2 */
export function ctrlcLang(text: string): 'pt' | 'en' | undefined {
  const first = text.replace(/^\uFEFF/, '').trimStart()
  if (first.startsWith(EN.itemClass)) return 'en'
  if (first.startsWith(PT.itemClass)) return 'pt'
  return undefined
}

/** Tira as faixas do modo avançado: "21(16-19)%" -> "21%", "50(40)%" -> "50%", "20.9(18.1-23)" -> "20.9". */
export function stripRanges(line: string): string {
  return line.replace(/([+-]?\d+(?:[.,]\d+)?)\((?:[+-]?\d+(?:[.,]\d+)?)(?:-[+-]?\d+(?:[.,]\d+)?)?\)/g, '$1')
}

function cleanModLine(line: string): string {
  // "— Valor não escalável" (pt, visto nas amostras) / "— Unscalable Value" (en)
  return stripRanges(line).replace(/\s*—\s*(?:Valor não escalável|Unscalable Value)\s*$/, '').trim()
}

/**
 * Lê o Ctrl+C nos dois idiomas do cliente. `bases` = nomes de base do idioma do texto (pt -> inglês; no inglês o
 * próprio nome). No inglês os mods já vêm como o PoB lê: não passam pelo dicionário.
 */
export function parseCtrlC(text: string, dict: ModDictionary, bases?: BaseResolver): ParsedItem {
  const L = ctrlcLang(text) === 'en' ? EN : PT
  const rawLines = text.replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+$/, ''))
  const sections: string[][] = [[]]
  for (const l of rawLines) {
    if (SEP.test(l)) sections.push([])
    else if (l.trim() !== '') sections[sections.length - 1]!.push(l)
  }
  const item: ParsedItem = { attrReq: {}, corrupted: false, cannotUseNotice: false, lines: [], warnings: [], advanced: false, shown: {}, augmented: [] }

  // Cabeçalho: classe, raridade, aviso de uso e (às vezes) os nomes.
  const head = sections[0] ?? []
  const cls = head.find((l) => l.replace(/^\uFEFF/, '').startsWith(L.itemClass))
  const rar = head.find((l) => l.startsWith(L.rarity))
  if (!cls || !rar) throw new CtrlCError('isto não parece o texto de um item copiado do PoE2 (Ctrl+C)')
  item.lang = L.lang
  item.itemClass = cls.replace(/^\uFEFF/, '').slice(L.itemClass.length).trim()
  const rarTxt = rar.slice(L.rarity.length).trim()
  item.rarity = L.rarities[rarTxt]
  if (!item.rarity) throw new CtrlCError(`raridade "${rarTxt}" ainda não vista nas amostras: sem dado`)
  let names = head.filter((l) => l !== cls && l !== rar && !L.cannotUse.test(l))
  item.cannotUseNotice = head.some((l) => L.cannotUse.test(l))
  let next = 1
  if (names.length === 0) {
    // Quando há o aviso de uso, os nomes vêm na seção seguinte (amostras 02 e 04).
    names = sections[1] ?? []
    next = 2
  }
  if (item.rarity === 'MAGIC') {
    item.name = names[0]
    const found = bases?.findIn(names[0] ?? '')
    if (found) { item.basePt = found.pt; item.baseEn = found.en }
  } else {
    item.name = names.length > 1 ? names[0] : undefined
    item.basePt = names[names.length - 1]
    item.baseEn = item.basePt ? bases?.exact(item.basePt) : undefined
  }

  // Ctrl+C simples: o jogo não põe os cabeçalhos "{ ... }"; os mods vêm soltos numa seção depois do nível do item.
  // Até a 0.1.96 essas linhas sumiam sem aviso e o item era avaliado como se não tivesse mods.
  const simples = !rawLines.some((l) => l.startsWith('{')) && item.rarity !== 'NORMAL'
  for (const sec of sections.slice(next)) {
    // Seção de mods do modo avançado: cada mod vem depois de um cabeçalho "{ ... }".
    if (sec.some((l) => l.startsWith('{'))) {
      item.advanced = true
      let kind: ParsedLine['kind'] | 'unknown' = 'unknown'
      for (const l of sec) {
        if (l.startsWith('{')) { kind = L.header(l); if (kind === 'unknown') item.warnings.push(`tipo de mod desconhecido: ${l}`); continue }
        if (kind === 'unknown') continue
        addLine(item, dict, cleanModLine(l), kind, L.lang)
      }
      continue
    }
    // seção de mods = tem pelo menos um mod da lista oficial do trade; as outras linhas dela ficam como "sem dado", à vista
    const deMods = simples && item.itemLevel !== undefined && sec.some((l) => !/\((?:rune|implicit)\)$/.test(l) && dict.conheceMod(cleanModLine(l), L.lang))
    for (const l of sec) {
      let m: RegExpMatchArray | null
      if ((m = l.match(L.itemLevel))) item.itemLevel = Number(m[1])
      else if ((m = l.match(L.quality))) item.quality = Number(m[1])
      else if ((m = l.match(L.sockets))) item.sockets = m[1]!.trim().split(/\s+/).filter((s) => s === 'S').length
      else if (l.startsWith(L.requires)) parseReq(item, l.slice(L.requires.length), L)
      else if (l === L.corrupted) item.corrupted = true
      // Propriedades: só os rótulos vistos nas amostras.
      else if (parseProp(item, l, L)) continue
      else if (/\s\(rune\)$/.test(l)) addLine(item, dict, cleanModLine(l.replace(/\s\(rune\)$/, '')), 'rune', L.lang)
      // Ctrl+C simples do cliente em inglês: o jogo marca o implícito com "(implicit)" (item do teste do PoB)
      else if (L.lang === 'en' && /\s\(implicit\)$/.test(l)) addLine(item, dict, cleanModLine(l.replace(/\s\(implicit\)$/, '')), 'implicit', L.lang)
      else if (l.startsWith(L.grantsSkill)) addGrantedSkill(item, dict, l, L.lang)
      else if (deMods) addLine(item, dict, cleanModLine(l), 'explicit', L.lang)
    }
  }
  return item
}

/** Lê uma linha de propriedade (só os rótulos vistos em itens reais). */
function parseProp(item: ParsedItem, l: string, L: Labels): boolean {
  for (const [re, set] of L.props) {
    const m = l.match(re)
    if (!m) continue
    const keys = set(item, m)
    if (/\(augmented\)\s*$/.test(l)) item.augmented.push(...keys)
    return true
  }
  return false
}

/**
 * "Concede Habilidade: Nível 8 Malícia (Nível máx. 12)" (Ctrl+C, amostra 03) ou "Concede Habilidade: Disparo Flamejante nível 2"
 * -> "Grants Skill: Level 8 Malice". Nome sem par na lista oficial = sem tradução (fica fora das contas e aparece em outros efeitos).
 */
function addGrantedSkill(item: ParsedItem, dict: ModDictionary, l: string, lang: 'pt' | 'en'): void {
  if (lang === 'en') {
    // "Grants Skill: Level 11 Volatile Dead" (forma que o PoB lê); o "(Max Level ...)" do jogo sai
    const en = l.replace(/\s*\([^)]*\)\s*$/, '').trim()
    item.lines.push({ pt: en, en, status: 'traduzida', kind: 'implicit' })
    return
  }
  const pt = l.replace(/\s*\(Nível máx\.[^)]*\)\s*$/, '').trim()
  const m = /^Concede Habilidade: (?:Nível (\d+) (.+)|(.+) nível (\d+))$/.exec(pt)
  const level = m?.[1] ?? m?.[4]
  const en = m ? dict.grantedSkill((m[2] ?? m[3])!) : undefined
  item.lines.push(en && level ? { pt, en: `Grants Skill: Level ${level} ${en}`, status: 'traduzida', kind: 'implicit' } : { pt, status: 'sem-traducao', kind: 'implicit' })
}

function addLine(item: ParsedItem, dict: ModDictionary, pt: string, kind: ParsedLine['kind'], lang: 'pt' | 'en' = 'pt'): void {
  // cliente em inglês: a linha já é o texto que o PoB lê (se ele não entender, volta em "o PoB não calcula")
  if (lang === 'en') { item.lines.push({ pt, en: pt, status: 'traduzida', kind }); return }
  const t = dict.translateLine(pt)
  item.lines.push({ pt, en: t.en, status: t.status, candidates: t.candidates, kind })
}

function parseReq(item: ParsedItem, s: string, L: Labels): void {
  for (const part of s.split(',').map((p) => p.replace(/\s*\(unmet\)\s*/g, ' ').trim())) {
    let m: RegExpMatchArray | null
    if ((m = part.match(L.reqLevel))) item.levelReq = Number(m[1])
    else if ((m = part.match(/^(\d+) (\S+)$/))) {
      const attr = L.attrs[m[2]!]
      if (attr) item.attrReq[attr] = Number(m[1])
      else item.warnings.push(`exigência "${part}" ainda não vista nas amostras: sem dado`)
    } else item.warnings.push(`exigência "${part}" não reconhecida`)
  }
}

/**
 * Monta o texto no formato que o PoB lê (o mesmo do ItemClass:BuildRaw).
 * Linhas sem tradução segura NÃO entram (o PoB não as entenderia); elas voltam na lista "sem dado".
 */
export function toPobRaw(item: ParsedItem): { raw: string; skipped: ParsedLine[] } {
  if (!item.baseEn) throw new CtrlCError(item.warnings[0] ?? 'base desconhecida')
  const out: string[] = [`Rarity: ${item.rarity}`]
  if (item.rarity === 'RARE' || item.rarity === 'UNIQUE') out.push(item.name ?? 'Item')
  out.push(item.baseEn)
  if (item.itemLevel) out.push(`Item Level: ${item.itemLevel}`)
  // Sem a linha de qualidade no jogo = qualidade 0 (o PoB, sozinho, suporia 20).
  out.push(`Quality: ${item.quality ?? 0}`)
  if (item.sockets) out.push(`Sockets: ${Array(item.sockets).fill('S').join(' ')}`)
  if (item.levelReq) out.push(`LevelReq: ${item.levelReq}`)
  const ok = item.lines.filter((l) => l.status === 'traduzida' && l.en)
  const skipped = item.lines.filter((l) => !(l.status === 'traduzida' && l.en))
  const tag = { rune: '{rune}', corruption: '{enchant}', implicit: '', explicit: '' } as const
  const implicits = ok.filter((l) => l.kind !== 'explicit')
  out.push(`Implicits: ${implicits.length}`)
  for (const kind of ['rune', 'corruption', 'implicit'] as const) {
    for (const l of implicits.filter((x) => x.kind === kind)) out.push(tag[kind] + l.en)
  }
  for (const l of ok.filter((x) => x.kind === 'explicit')) out.push(l.en!)
  if (item.corrupted) out.push('Corrupted')
  return { raw: out.join('\n'), skipped }
}

export interface PropMismatch {
  prop: keyof ShownProps
  game: number
  pob?: number
}

/**
 * Confere o que o jogo mostrou com o que o PoB calculou para o mesmo item.
 * Diferença = tradução de base/mod errada ou mecânica que o PoB não entende. O selo avisa.
 */
export function crossCheck(shown: ShownProps, pob: Partial<Record<keyof ShownProps, number>> | undefined): PropMismatch[] {
  const out: PropMismatch[] = []
  for (const k of Object.keys(shown) as (keyof ShownProps)[]) {
    const g = shown[k]!
    const p = pob?.[k]
    const tol = k === 'attackRate' || k === 'critChance' ? 0.011 : 0
    if (typeof p !== 'number' || Math.abs(p - g) > tol) out.push({ prop: k, game: g, pob: p })
  }
  return out
}
