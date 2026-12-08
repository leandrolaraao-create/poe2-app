// Leitor do texto do Ctrl+C do PoE2 (cliente em português) -> texto de item no formato do Path of Building.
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
  /** texto original (sem faixas e marcas) */
  pt: string
  en?: string
  status: 'traduzida' | 'sem-traducao' | 'ambigua'
  candidates?: string[]
  kind: 'implicit' | 'explicit' | 'rune' | 'corruption'
}

export interface ParsedItem {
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

// Rótulos vistos nas amostras.
const RARITY_PT: Record<string, Rarity> = { 'Único': 'UNIQUE', 'Raro': 'RARE', 'Mágico': 'MAGIC', Normal: 'NORMAL' }
const SEP = /^-{8}\s*$/
const CANNOT_USE = 'Você não pode usar este item. Os efeitos serão ignorados.'
// Atributos nas exigências: "For" e "Int" vistos nas amostras. Destreza ainda não apareceu.
const ATTR_PT: Record<string, 'str' | 'dex' | 'int'> = { For: 'str', Des: 'dex', Int: 'int' }

/** Tira as faixas do modo avançado: "21(16-19)%" -> "21%", "50(40)%" -> "50%", "20.9(18.1-23)" -> "20.9". */
export function stripRanges(line: string): string {
  return line.replace(/([+-]?\d+(?:[.,]\d+)?)\((?:[+-]?\d+(?:[.,]\d+)?)(?:-[+-]?\d+(?:[.,]\d+)?)?\)/g, '$1')
}

function cleanModLine(line: string): string {
  return stripRanges(line).replace(/\s*—\s*Valor não escalável\s*$/, '').trim()
}

function headerKind(h: string): ParsedLine['kind'] | 'unknown' {
  if (/^\{\s*Modificador Implícito/.test(h)) return 'implicit'
  if (/^\{\s*Modificador (?:de Prefixo|de Sufixo|Único)/.test(h)) return 'explicit'
  if (/^\{\s*Melhoria de Corrupção/.test(h)) return 'corruption'
  return 'unknown'
}

export function parseCtrlC(text: string, dict: ModDictionary, bases?: BaseResolver): ParsedItem {
  const rawLines = text.replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+$/, ''))
  const sections: string[][] = [[]]
  for (const l of rawLines) {
    if (SEP.test(l)) sections.push([])
    else if (l.trim() !== '') sections[sections.length - 1]!.push(l)
  }
  const item: ParsedItem = { attrReq: {}, corrupted: false, cannotUseNotice: false, lines: [], warnings: [], advanced: false, shown: {}, augmented: [] }

  // Cabeçalho: classe, raridade, aviso de uso e (às vezes) os nomes.
  const head = sections[0] ?? []
  const cls = head.find((l) => l.startsWith('Classe do Item: '))
  const rar = head.find((l) => l.startsWith('Raridade: '))
  if (!cls || !rar) throw new CtrlCError('isto não parece o texto de um item copiado do PoE2 (Ctrl+C)')
  item.itemClass = cls.slice('Classe do Item: '.length).trim()
  const rarPt = rar.slice('Raridade: '.length).trim()
  item.rarity = RARITY_PT[rarPt]
  if (!item.rarity) throw new CtrlCError(`raridade "${rarPt}" ainda não vista nas amostras: sem dado`)
  let names = head.filter((l) => l !== cls && l !== rar && l !== CANNOT_USE)
  item.cannotUseNotice = head.includes(CANNOT_USE)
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

  for (const sec of sections.slice(next)) {
    // Seção de mods do modo avançado: cada mod vem depois de um cabeçalho "{ ... }".
    if (sec.some((l) => l.startsWith('{'))) {
      item.advanced = true
      let kind: ParsedLine['kind'] | 'unknown' = 'unknown'
      for (const l of sec) {
        if (l.startsWith('{')) { kind = headerKind(l); if (kind === 'unknown') item.warnings.push(`tipo de mod desconhecido: ${l}`); continue }
        if (kind === 'unknown') continue
        addLine(item, dict, cleanModLine(l), kind)
      }
      continue
    }
    for (const l of sec) {
      let m: RegExpMatchArray | null
      if ((m = l.match(/^Nível do Item: (\d+)/))) item.itemLevel = Number(m[1])
      else if ((m = l.match(/^Qualidade: \+?(\d+)%/))) item.quality = Number(m[1])
      else if ((m = l.match(/^Encaixes: (.+)$/))) item.sockets = m[1]!.trim().split(/\s+/).filter((s) => s === 'S').length
      else if (l.startsWith('Requer: ')) parseReq(item, l.slice('Requer: '.length))
      else if (l === 'Corrompido') item.corrupted = true
      // Propriedades: só os rótulos vistos nas amostras.
      else if (parseProp(item, l)) continue
      else if (/\s\(rune\)$/.test(l)) addLine(item, dict, cleanModLine(l.replace(/\s\(rune\)$/, '')), 'rune')
      else if (l.startsWith('Concede Habilidade: ')) addGrantedSkill(item, dict, l)
    }
  }
  return item
}

const num = (v: string) => Number(v.replace(',', '.'))
const PROPS: [RegExp, (item: ParsedItem, m: RegExpMatchArray) => (keyof ShownProps)[]][] = [
  [/^Armadura: (\d+)/, (i, m) => { i.shown.armour = Number(m[1]); return ['armour'] }],
  [/^Escudo de Energia: (\d+)/, (i, m) => { i.shown.energyShield = Number(m[1]); return ['energyShield'] }],
  [/^Espírito: (\d+)/, (i, m) => { i.shown.spirit = Number(m[1]); return ['spirit'] }],
  [/^Dano Físico: (\d+)-(\d+)/, (i, m) => { i.shown.physMin = Number(m[1]); i.shown.physMax = Number(m[2]); return ['physMin', 'physMax'] }],
  [/^Ataques por Segundo: (\d+[.,]\d+)/, (i, m) => { i.shown.attackRate = num(m[1]!); return ['attackRate'] }],
  [/^Chance de Golpe Crítico: (\d+[.,]\d+)%/, (i, m) => { i.shown.critChance = num(m[1]!); return ['critChance'] }],
  [/^Tempo de Recarregamento: (\d+[.,]\d+)/, (i, m) => { i.shown.reloadTime = num(m[1]!); return ['reloadTime'] }]
]

/** Lê uma linha de propriedade (só os rótulos vistos em itens reais). */
function parseProp(item: ParsedItem, l: string): boolean {
  for (const [re, set] of PROPS) {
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
function addGrantedSkill(item: ParsedItem, dict: ModDictionary, l: string): void {
  const pt = l.replace(/\s*\(Nível máx\.[^)]*\)\s*$/, '').trim()
  const m = /^Concede Habilidade: (?:Nível (\d+) (.+)|(.+) nível (\d+))$/.exec(pt)
  const level = m?.[1] ?? m?.[4]
  const en = m ? dict.grantedSkill((m[2] ?? m[3])!) : undefined
  item.lines.push(en && level ? { pt, en: `Grants Skill: Level ${level} ${en}`, status: 'traduzida', kind: 'implicit' } : { pt, status: 'sem-traducao', kind: 'implicit' })
}

function addLine(item: ParsedItem, dict: ModDictionary, pt: string, kind: ParsedLine['kind']): void {
  const t = dict.translateLine(pt)
  item.lines.push({ pt, en: t.en, status: t.status, candidates: t.candidates, kind })
}

function parseReq(item: ParsedItem, s: string): void {
  for (const part of s.split(',').map((p) => p.replace(/\s*\(unmet\)\s*/g, ' ').trim())) {
    let m: RegExpMatchArray | null
    if ((m = part.match(/^Nível (\d+)$/))) item.levelReq = Number(m[1])
    else if ((m = part.match(/^(\d+) (\S+)$/))) {
      const attr = ATTR_PT[m[2]!]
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
