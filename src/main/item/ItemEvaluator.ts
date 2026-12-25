import { conditionView, type ConditionRow } from '@shared/conditions'
import { COND_ESTADOS, COND_TEXT } from '../build/condData'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { EngineProcess } from '../engine/EngineProcess'
import { evaluate, MOSTRADOS, type ItemEvaluation } from '@shared/evaluate'
import type { CompareResult } from '@shared/engine'
import { ModDictionary, type TradeStatsFile } from './modDictionary'
import { NaoEItemError, crossCheck, ctrlcLang, parseCtrlC, toPobRaw, type BaseResolver, type ParsedItem, type ParsedLine, type PropMismatch } from './ctrlc'
import { loadBaseResolver, loadBaseResolverEn } from './baseNames'
import { pesosDe, type Pesos } from '@shared/nota'
import { Craft, type CraftDados } from '@shared/craft'
import { buscaDoItem, type BuscaDoItem } from '../precos/buscaItem'

export interface EvaluationOutcome {
  ok: boolean
  /** mensagem para o selo quando não deu para avaliar */
  error?: string
  evaluation?: ItemEvaluation
  /** linhas do item que não entraram na conta (sem tradução ou ambíguas) */
  skippedLines: ParsedLine[]
  /** linhas que o PoB recebeu mas não entendeu */
  pobUnsupported: string[]
  /** propriedades em que o PoB e o jogo discordam (tradução errada ou mecânica não suportada) */
  mismatches: PropMismatch[]
  warnings: string[]
  /** mods do item que dependem de um estado (congelado, inflamado...): ativo ou parado na build */
  conditions?: ConditionRow[]
  /**
   * só com outrosDepois: preenche a lista "outros efeitos" de cada slot (fica por último porque é a parte mais demorada
   * e não muda nenhum número nem o veredito). Sem chamar, a lista fica vazia.
   */
  completarOutros?: () => Promise<void>
  /** texto do item no formato do PoB (para o "Por que esse número?" com o item trocado) */
  pobRaw?: string
  /** nome do item como veio do jogo */
  itemName?: string
  /** fase 7: item mágico, raro ou único cuja cópia veio sem nenhum mod explícito */
  semMods?: boolean
  /** o texto não é a cópia de um item: não entra na lista da bolsa */
  naoEItem?: boolean
  /** fase 6b: busca do item no trade oficial */
  trade?: BuscaDoItem
}

const BASE_KEYS = ['physMin', 'physMax', 'attackRate', 'critChance', 'reloadTime', 'armour', 'evasion', 'energyShield', 'spirit'] as const

/**
 * Base pt sem par certo: entre as bases en do mesmo trecho da lista do trade, fica a única cujos valores de base
 * no PoB batem com as propriedades NÃO "(augmented)" do texto do jogo. Duas fontes de dado tendo que concordar;
 * se sobrar zero ou mais de uma, continua sem dado.
 */
export async function resolveBaseByProps(engine: Pick<EngineProcess, 'request'>, parsed: ParsedItem, candidates: string[]): Promise<{ en?: string; why?: string }> {
  if (candidates.length === 0) return {}
  const keys = BASE_KEYS.filter((k) => parsed.shown[k] !== undefined && !parsed.augmented.includes(k))
  if (keys.length === 0) return { why: `base "${parsed.basePt}": o texto não tem propriedade sem mod para reconhecer a base` }
  const res = await engine.request('base_info', { names: candidates })
  const infos = Array.isArray(res) ? res : []
  const close = (a: number, b: number) => Math.abs(a - b) < 0.005
  const hits = infos.filter((b) => keys.every((k) => b[k] !== undefined && close(b[k]!, parsed.shown[k]!)))
  if (hits.length === 1) return { en: hits[0]!.name }
  return { why: `base "${parsed.basePt}": ${hits.length} bases possíveis pelas propriedades, sem dado para escolher` }
}

/** Ctrl+C -> PoB -> avaliação. Um pedido de cada vez (a tecla já garante isso). */

export class ItemEvaluator {
  /** skills acompanhadas (grupo e ativa no PoB), além da principal */
  track: { group: number; active: number }[] = []
  /** fase 4b: pesos da nota (objetivo escolhido nas Configurações) */
  pesos: Pesos = pesosDe('equilibrio', 50)
  /** fase 6b: liga e fração do valor mínimo da busca no trade */
  liga = ''
  tradeFracao = 0.8

  readonly dict: ModDictionary
  private bases?: BaseResolver
  /** cliente em inglês: nomes de base do trade en */
  private basesEn?: BaseResolver

  /** dados do craft (mods que nascem em cada base), lidos na primeira busca do trade */
  private craft?: Craft | null
  private modsDaBase = new Map<string, ReadonlySet<string>>()

  private busca(parsed: ParsedItem): BuscaDoItem | undefined {
    if (this.craft === undefined) {
      try { this.craft = new Craft(JSON.parse(readFileSync(join(this.dataDir, '..', 'craft', 'craft.json'), 'utf8')) as CraftDados) } catch { this.craft = null /* sem os dados: vale só o tipo do item */ }
    }
    const nome = parsed.baseEn ?? parsed.basePt ?? ''
    let ids = this.modsDaBase.get(nome)
    const base = ids ? undefined : this.craft?.base(nome)
    if (base) this.modsDaBase.set(nome, (ids = new Set(this.craft!.possiveis(base, 100).flatMap((m) => m.h.map(([h]) => h)))))
    return buscaDoItem(parsed, this.dict, this.liga, this.tradeFracao, ids)
  }

  constructor(private readonly engine: EngineProcess, private readonly dataDir: string) {
    const read = (f: string) => JSON.parse(readFileSync(join(dataDir, f), 'utf8')) as TradeStatsFile
    this.dict = new ModDictionary(read('stats-ptbr.json'), read('stats-en.json'))
    const pt = join(dataDir, 'items-ptbr.json'), en = join(dataDir, 'items-en.json')
    if (existsSync(pt) && existsSync(en)) this.bases = loadBaseResolver(JSON.parse(readFileSync(pt, 'utf8')), JSON.parse(readFileSync(en, 'utf8')))
    if (existsSync(en)) this.basesEn = loadBaseResolverEn(JSON.parse(readFileSync(en, 'utf8')))
  }

  /** Fase 6c: só a busca do trade (sem o PoB), para consultar preço mesmo sem build importada. */
  buscaDoTexto(text: string): BuscaDoItem | undefined {
    try {
      const parsed = parseCtrlC(text, this.dict, ctrlcLang(text) === 'en' ? this.basesEn : this.bases)
      return parsed.unidentified ? undefined : this.busca(parsed)
    } catch { return undefined }
  }

  /** outrosDepois: devolve assim que os números estão prontos; quem chama pede a lista "outros efeitos" depois */
  async evaluateText(text: string, opts: { outrosDepois?: boolean } = {}): Promise<EvaluationOutcome> {
    // cliente em inglês ou em português: os dois são aceitos (o texto diz qual é)
    const en = ctrlcLang(text) === 'en'
    let parsed
    try {
      parsed = parseCtrlC(text, this.dict, en ? this.basesEn : this.bases)
    } catch (err) {
      return { ok: false, error: (err as Error).message, skippedLines: [], pobUnsupported: [], mismatches: [], warnings: [], naoEItem: err instanceof NaoEItemError }
    }
    // sem os mods, a comparação diria "pior" e a busca acharia o item mais barato da base: os dois enganam
    if (parsed.unidentified) return { ok: false, error: 'item não identificado: identifique e copie de novo', skippedLines: [], pobUnsupported: [], mismatches: [], warnings: parsed.warnings, itemName: parsed.name ?? parsed.basePt }
    const semMods = parsed.rarity !== 'NORMAL' && !parsed.lines.some((l) => l.kind === 'explicit')
    let trade: BuscaDoItem | undefined
    try { trade = this.busca(parsed) } catch { /* sem busca: o resto vale */ }
    // cliente em inglês: base de item raro/único que não está na lista do trade (ex.: base nova) vai como veio; o PoB diz se conhece
    if (en && !parsed.baseEn && parsed.basePt && parsed.rarity !== 'MAGIC') parsed.baseEn = parsed.basePt
    if (!en && !parsed.baseEn && parsed.basePt && this.bases) {
      const r = await resolveBaseByProps(this.engine, parsed, this.bases.candidates(parsed.basePt))
      if (r.en) { parsed.baseEn = r.en; parsed.warnings.push(`base "${parsed.basePt}" reconhecida pelas propriedades: ${r.en}`) }
      else if (r.why) parsed.warnings.push(r.why)
    }
    if (!parsed.baseEn) {
      const msg = parsed.basePt
        ? `base "${parsed.basePt}" sem par em inglês nos dados do trade: o PoB não consegue calcular este item`
        : `não achei a base no nome "${parsed.name ?? '?'}": o PoB não consegue calcular este item`
      return { ok: false, error: msg, skippedLines: [], pobUnsupported: [], mismatches: [], warnings: [msg, ...parsed.warnings], itemName: parsed.name, trade, semMods }
    }
    const { raw, skipped } = toPobRaw(parsed)
    try {
      const result = await this.engine.request('compare', { raw, track: this.track })
      if (result.slots.length === 0) {
        return { ok: false, error: 'este item não vai em nenhum slot de equipamento da build', skippedLines: skipped, pobUnsupported: result.item.unsupportedLines, mismatches: [], warnings: parsed.warnings, itemName: parsed.name, trade, semMods }
      }
      const props = Array.isArray(result.item.props) ? {} : result.item.props
      const evaluation = evaluate(result, this.pesos)
      const completarOutros = async (): Promise<void> => {
        try {
          const others = await this.otherEffects(parsed, raw, result)
          for (const s of evaluation.slots) s.others = others.get(s.slot) ?? []
        } catch { /* sem a lista de outros efeitos: o resto da avaliação vale */ }
      }
      if (!opts.outrosDepois) await completarOutros()
      let conditions: ConditionRow[] | undefined
      try {
        const k = await this.engine.request('conditions_keys', { data: COND_TEXT, raw })
        const ptOf = new Map(parsed.lines.filter((l) => l.en).map((l) => [l.en!, l.pt]))
        const items = Array.isArray(k.item) ? k.item : []
        if (items.length) conditions = conditionView({ linhas: items, caixasSemFonte: [] }, [], false, (l) => ptOf.get(l) ?? this.dict.toPt(l), COND_ESTADOS).rows
      } catch { /* sem o grafo de condições: o resto da avaliação vale */ }
      return {
        pobRaw: raw,
        ...(opts.outrosDepois ? { completarOutros } : {}),
        conditions,
        trade,
        semMods,
        ok: true, evaluation, skippedLines: skipped, pobUnsupported: result.item.unsupportedLines,
        mismatches: crossCheck(parsed.shown, props), warnings: parsed.warnings, itemName: parsed.name ?? parsed.basePt
      }
    } catch (err) {
      return { ok: false, error: (err as Error).message, skippedLines: skipped, pobUnsupported: [], mismatches: [], warnings: parsed.warnings, itemName: parsed.name, trade, semMods }
    }
  }

  /**
   * Nada do item some: cada mod que não mexe em nenhum número mostrado vai para "outros efeitos", com o motivo.
   * Como saber: o PoB calcula o item sem aquele mod; se nada mostrado muda (nem o DPS das skills acompanhadas), o mod não
   * entra nas contas mostradas. Linhas sem tradução e linhas que o PoB não entende também vão para a lista.
   */
  private async otherEffects(parsed: ParsedItem, raw: string, full: CompareResult): Promise<Map<string, string[]>> {
    const out = new Map<string, string[]>(full.slots.map((s) => [s.slot, []]))
    const addAll = (line: string) => out.forEach((l) => l.push(line))
    const unsupported = new Set(full.item.unsupportedLines)
    // cada linha que entra na conta: o PoB calcula o item sem ela (até 12 linhas; daí em diante não entra mais nada na lista)
    const sem: string[] = []
    const passos: (() => void)[] = []
    for (let i = 0; i < parsed.lines.length; i++) {
      const l = parsed.lines[i]!
      if (l.status !== 'traduzida' || !l.en) { passos.push(() => addAll(`${l.pt} · o app não traduziu esta linha: fora das contas`)); continue }
      if (unsupported.has(l.en)) { passos.push(() => addAll(`${l.pt} · o PoB não calcula este efeito`)); continue }
      if (/^Grants Skill:/.test(l.en)) { passos.push(() => addAll(`${l.pt} · skill do item: DPS dela ainda sem dado`)); continue }
      if (sem.length >= 12) break
      const n = sem.push(toPobRaw({ ...parsed, lines: parsed.lines.filter((_, j) => j !== i) }).raw)
      passos.push(() => { for (const x of iguais) if (x.linha === n) out.get(x.slot)?.push(`${l.pt} · não muda nenhum número mostrado`) })
    }
    const r = sem.length ? await this.engine.request('compare_linhas', { raw, track: this.track, sem, mostrados: MOSTRADOS }) : undefined
    const iguais = r && Array.isArray(r.iguais) ? r.iguais : []
    for (const p of passos) p()
    return out
  }
}
