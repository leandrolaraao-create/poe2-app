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
  /** corruption = "Melhoria"/"Enhancement": encantamento da corrupção ou unção */
  kind: 'implicit' | 'explicit' | 'rune' | 'corruption'
  /** marcas do mod no jogo; no trade cada uma é um grupo separado */
  marcas?: MarcaMod[]
  /** "— 20% Increased" no cabeçalho (catalisador, efeito de sufixos...): o texto mostra o valor SEM esse aumento */
  aumento?: number
  /** o cabeçalho do mod não é de nenhum tipo conhecido: a linha fica à vista, fora das contas */
  tipoDesconhecido?: boolean
}

export type MarcaMod = 'fractured' | 'crafted' | 'desecrated'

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
  /** corrompido uma ou duas vezes */
  corrupted: boolean
  /** espelhado ou santificado: as moedas não mexem mais (texto como o PoB lê) */
  travado?: 'Mirrored' | 'Sanctified'
  /** o jogo ainda não mostra os mods */
  unidentified: boolean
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
  evasion?: number
  energyShield?: number
  spirit?: number
  physMin?: number
  physMax?: number
  attackRate?: number
  critChance?: number
  reloadTime?: number
}

export class CtrlCError extends Error {}
/** o texto não tem o cabeçalho de um item copiado do jogo */
export class NaoEItemError extends CtrlCError {}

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
  corrupted: RegExp
  mirrored: string
  sanctified: string
  unidentified: string
  grantsSkill: RegExp
  /** nome com o aviso de qualidade ou de base excepcional -> nome da base */
  semQualidade: (nome: string) => string
  /** tipo do mod pelo cabeçalho, sem o nome do mod (que vem entre aspas) */
  header: (h: string) => ParsedLine['kind'] | 'unknown'
  marcas: [RegExp, MarcaMod][]
  props: [RegExp, (item: ParsedItem, m: RegExpMatchArray) => (keyof ShownProps)[]][]
}

const num = (v: string) => Number(v.replace(',', '.'))
type PropRow = Labels['props'][number]
/** as mesmas propriedades nos dois idiomas; só o rótulo muda */
function propRows(l: { armour: string; evasion: string; es: string; spirit: string; phys: string; aps: string; crit: string; reload: string }): PropRow[] {
  return [
    [new RegExp(`^${l.armour}: (\\d+)`), (i, m) => { i.shown.armour = Number(m[1]); return ['armour'] }],
    [new RegExp(`^${l.evasion}: (\\d+)`), (i, m) => { i.shown.evasion = Number(m[1]); return ['evasion'] }],
    [new RegExp(`^${l.es}: (\\d+)`), (i, m) => { i.shown.energyShield = Number(m[1]); return ['energyShield'] }],
    [new RegExp(`^${l.spirit}: (\\d+)`), (i, m) => { i.shown.spirit = Number(m[1]); return ['spirit'] }],
    [new RegExp(`^${l.phys}: (\\d+)-(\\d+)`), (i, m) => { i.shown.physMin = Number(m[1]); i.shown.physMax = Number(m[2]); return ['physMin', 'physMax'] }],
    [new RegExp(`^${l.aps}: (\\d+[.,]\\d+)`), (i, m) => { i.shown.attackRate = num(m[1]!); return ['attackRate'] }],
    [new RegExp(`^${l.crit}: (\\d+[.,]\\d+)%`), (i, m) => { i.shown.critChance = num(m[1]!); return ['critChance'] }],
    [new RegExp(`^${l.reload}: (\\d+[.,]\\d+)`), (i, m) => { i.shown.reloadTime = num(m[1]!); return ['reloadTime'] }]
  ]
}

// Cliente pt-BR: rótulos das amostras reais (tests/fixtures/ctrlc-ptbr) e, para o que nelas não aparece, os textos do
// próprio jogo: tabela ClientStrings do patch 1.0.1.2.2 (ItemPopup*, ModDescriptionLine*, ItemDisplay*, QualityItem...).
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
  corrupted: /^Corrompido(?: Duas Vezes)?$/,
  mirrored: 'Espelhado',
  sanctified: 'Santificado',
  unidentified: 'Sem Identificação',
  grantsSkill: /^Concede (?:a )?Habilidade: /,
  semQualidade: (n) => n.replace(/ de Qualidade Superior$/, '').replace(/ Excepciona(?:l|is)$/, ''),
  // "Criou Modificador de Prefixo", "Rompido: Modificador de Sufixo", "Profanado: ...", "Modificador Único Vaal"
  header: (h) => {
    if (/Modificador Implícito/.test(h)) return 'implicit'
    if (/Modificador (?:de Prefixo|de Sufixo|Único)/.test(h)) return 'explicit'
    if (/^\{\s*Melhoria/.test(h)) return 'corruption'
    return 'unknown'
  },
  marcas: [[/\bRompido:/, 'fractured'], [/\bCriou\b/, 'crafted'], [/\bProfanado:/, 'desecrated']],
  props: propRows({ armour: 'Armadura', evasion: 'Evasão', es: 'Escudo de Energia', spirit: 'Espírito', phys: 'Dano Físico', aps: 'Ataques por Segundo', crit: 'Chance de Golpe Crítico', reload: 'Tempo de (?:Recarregamento|Recarga)' })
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
  corrupted: /^(?:Twice )?Corrupted$/,
  mirrored: 'Mirrored',
  sanctified: 'Sanctified',
  unidentified: 'Unidentified',
  grantsSkill: /^Grants Skill: /,
  semQualidade: (n) => n.replace(/^(?:Superior|Exceptional) /, ''),
  // "Crafted Prefix Modifier", "Fractured Crafted Prefix Modifier", "Desecrated Suffix Modifier", "Vaal Unique Modifier"
  header: (h) => {
    if (/\bImplicit Modifier/.test(h)) return 'implicit'
    if (/\b(?:Prefix|Suffix|Unique) Modifier/.test(h)) return 'explicit'
    if (/\bEnhancement\b/.test(h)) return 'corruption'
    return 'unknown'
  },
  marcas: [[/\bFractured\b/, 'fractured'], [/\bCrafted\b/, 'crafted'], [/\bDesecrated\b/, 'desecrated']],
  props: propRows({ armour: 'Armour', evasion: 'Evasion Rating', es: 'Energy Shield', spirit: 'Spirit', phys: 'Physical Damage', aps: 'Attacks per Second', crit: 'Critical Hit Chance', reload: 'Reload Time' })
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

// "— Valor não escalável" (pt, visto nas amostras) / "— Unscalable Value" (en)
const SEM_ESCALA = /\s*—\s*(?:Valor não escalável|Unscalable Value)\s*$/

function cleanModLine(line: string): string {
  return stripRanges(line).replace(SEM_ESCALA, '').trim()
}

/** Marcas que o Ctrl+C simples põe no fim da linha, em inglês nos dois idiomas do cliente: "(rune)", "(implicit)", "(crafted)"... */
const MARCA_FIM = /\s\((rune|implicit|enchant|crafted|fractured|desecrated)\)$/
function tirarMarcas(l: string): { texto: string; kind: ParsedLine['kind']; marcas: MarcaMod[]; tem: boolean } {
  let texto = l, kind: ParsedLine['kind'] = 'explicit', m: RegExpMatchArray | null
  const marcas: MarcaMod[] = []
  while ((m = texto.match(MARCA_FIM))) {
    texto = texto.slice(0, m.index)
    if (m[1] === 'rune' || m[1] === 'implicit') kind = m[1]
    else if (m[1] === 'enchant') kind = 'corruption'
    else marcas.push(m[1] as MarcaMod)
  }
  return { texto, kind, marcas, tem: texto !== l }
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
  const item: ParsedItem = { attrReq: {}, corrupted: false, unidentified: false, cannotUseNotice: false, lines: [], warnings: [], advanced: false, shown: {}, augmented: [] }

  // Cabeçalho: classe, raridade, aviso de uso e (às vezes) os nomes.
  const head = sections[0] ?? []
  const cls = head.find((l) => l.replace(/^\uFEFF/, '').startsWith(L.itemClass))
  const rar = head.find((l) => l.startsWith(L.rarity))
  if (!cls || !rar) throw new NaoEItemError('isto não parece o texto de um item copiado do PoE2 (Ctrl+C)')
  item.lang = L.lang
  item.itemClass = cls.replace(/^\uFEFF/, '').slice(L.itemClass.length).trim()
  const rarTxt = rar.slice(L.rarity.length).trim()
  item.rarity = L.rarities[rarTxt]
  if (/^(?:Gem|Gema|Currency|Moeda|Divination Card|Carta de Adivinhação)$/.test(rarTxt)) throw new CtrlCError('moeda ou gema: não é peça de equipamento, o app não compara')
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
    // "Superior Hermit Garb" / "Coroa do Deserto de Qualidade Superior": o nome da base vem dentro do aviso de qualidade
    if (item.basePt && !bases?.exact(item.basePt)) item.basePt = L.semQualidade(item.basePt)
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
      let extra: Partial<ParsedLine> = {}
      for (const l of sec) {
        if (l.startsWith('{')) {
          const tipo = l.split('"')[0]!
          kind = L.header(tipo)
          if (kind === 'unknown') item.warnings.push(`tipo de mod desconhecido: ${l}`)
          const marcas = L.marcas.filter(([re]) => re.test(tipo)).map(([, m]) => m)
          const mais = l.match(/—\s*(\d+)% (?:Increased|Aumentad[ao])\s*\}$/)
          extra = { ...(marcas.length ? { marcas } : {}), ...(mais ? { aumento: Number(mais[1]) } : {}) }
          continue
        }
        // antes estas linhas sumiam das contas sem aviso
        if (kind === 'unknown') { item.lines.push({ pt: cleanModLine(l), status: 'sem-traducao', kind: 'explicit', tipoDesconhecido: true }); continue }
        const { aumento, ...resto } = extra
        addLine(item, dict, cleanModLine(l), kind, L.lang, aumento && !SEM_ESCALA.test(l) ? extra : resto)
      }
      continue
    }
    // seção de mods = tem pelo menos um mod da lista oficial do trade; as outras linhas dela ficam como "sem dado", à vista
    const deMods = simples && item.itemLevel !== undefined && sec.some((l) => { const t = tirarMarcas(l); return t.kind === 'explicit' && dict.conheceMod(cleanModLine(t.texto), L.lang) })
    for (const l of sec) {
      let m: RegExpMatchArray | null
      if ((m = l.match(L.itemLevel))) item.itemLevel = Number(m[1])
      else if ((m = l.match(L.quality))) item.quality = Number(m[1])
      else if ((m = l.match(L.sockets))) item.sockets = m[1]!.trim().split(/\s+/).filter((s) => s === 'S').length
      else if (l.startsWith(L.requires)) parseReq(item, l.slice(L.requires.length), L)
      else if (L.corrupted.test(l)) item.corrupted = true
      else if (l === L.mirrored) item.travado = 'Mirrored'
      else if (l === L.sanctified) item.travado = 'Sanctified'
      else if (l === L.unidentified) item.unidentified = true
      // Propriedades: só os rótulos vistos nas amostras.
      else if (parseProp(item, l, L)) continue
      else if (MARCA_FIM.test(l)) {
        const t = tirarMarcas(l)
        addLine(item, dict, cleanModLine(t.texto), t.kind, L.lang, t.marcas.length ? { marcas: t.marcas } : {})
      }
      else if (L.grantsSkill.test(l)) addGrantedSkill(item, dict, l, L.lang)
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
  const m = /^Concede (?:a )?Habilidade: (?:Nível (\d+) (.+)|(.+) nível (\d+)|(.+))$/.exec(pt)
  const level = m?.[1] ?? m?.[4]
  const en = m ? dict.grantedSkill((m[2] ?? m[3] ?? m[5])!) : undefined
  // sem nível no texto ("Erguer Escudo"): o PoB também lê "Grants Skill: Raise Shield"
  item.lines.push(en ? { pt, en: `Grants Skill: ${level ? `Level ${level} ` : ''}${en}`, status: 'traduzida', kind: 'implicit' } : { pt, status: 'sem-traducao', kind: 'implicit' })
}

function addLine(item: ParsedItem, dict: ModDictionary, pt: string, kind: ParsedLine['kind'], lang: 'pt' | 'en' = 'pt', extra: Partial<ParsedLine> = {}): void {
  // cliente em inglês: a linha já é o texto que o PoB lê (se ele não entender, volta em "o PoB não calcula")
  if (lang === 'en') { item.lines.push({ pt, en: pt, status: 'traduzida', kind, ...extra }); return }
  const t = dict.translateLine(pt)
  item.lines.push({ pt, en: t.en, status: t.status, candidates: t.candidates, kind, ...extra })
}

function parseReq(item: ParsedItem, s: string, L: Labels): void {
  for (const part of s.split(',').map((p) => p.replace(/\s*\((?:unmet|augmented)\)\s*/g, ' ').trim())) {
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
  // Bases de mesmo nome (ex.: as Runeforged): o PoB escolhe a certa pelos atributos exigidos e pelos números da arma.
  const attrs = Object.entries(item.attrReq)
  if (attrs.length) out.push(`Requires: Level ${item.levelReq ?? 1}, ${attrs.map(([a, v]) => `${v} ${a}`).join(', ')}`)
  const s = item.shown
  if (s.physMin !== undefined && s.physMax !== undefined) out.push(`Physical Damage: ${s.physMin}-${s.physMax}`)
  if (s.critChance !== undefined) out.push(`Critical Hit Chance: ${s.critChance}%`)
  if (s.attackRate !== undefined) out.push(`Attacks per Second: ${s.attackRate}`)
  const ok = item.lines.filter((l) => l.status === 'traduzida' && l.en)
  const skipped = item.lines.filter((l) => !(l.status === 'traduzida' && l.en))
  const tag = { rune: '{rune}', corruption: '{enchant}', implicit: '', explicit: '' } as const
  const implicits = ok.filter((l) => l.kind !== 'explicit')
  out.push(`Implicits: ${implicits.length}`)
  // o aumento do cabeçalho vai como o PoB escreve: ele sabe que número da linha escala e com que precisão
  const linha = (l: ParsedLine) => tag[l.kind] + (l.aumento ? `{corruptedRange:${(100 + l.aumento) / 100}}` : '') + l.en
  for (const kind of ['rune', 'corruption', 'implicit'] as const) {
    for (const l of implicits.filter((x) => x.kind === kind)) out.push(linha(l))
  }
  for (const l of ok.filter((x) => x.kind === 'explicit')) out.push(linha(l))
  if (item.corrupted) out.push('Corrupted')
  if (item.travado) out.push(item.travado)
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
