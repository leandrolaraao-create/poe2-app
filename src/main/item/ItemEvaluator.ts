import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { EngineProcess } from '../engine/EngineProcess'
import { evaluate, type ItemEvaluation } from '@shared/evaluate'
import { ModDictionary, type TradeStatsFile } from './modDictionary'
import { crossCheck, parseCtrlC, toPobRaw, type BaseResolver, type ParsedItem, type ParsedLine, type PropMismatch } from './ctrlc'
import { loadBaseResolver } from './baseNames'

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
  /** nome do item como veio do jogo */
  itemName?: string
}

const BASE_KEYS = ['physMin', 'physMax', 'attackRate', 'critChance', 'reloadTime', 'armour', 'energyShield', 'spirit'] as const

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

  private dict: ModDictionary
  private bases?: BaseResolver

  constructor(private readonly engine: EngineProcess, dataDir: string) {
    const read = (f: string) => JSON.parse(readFileSync(join(dataDir, f), 'utf8')) as TradeStatsFile
    this.dict = new ModDictionary(read('stats-ptbr.json'), read('stats-en.json'))
    const pt = join(dataDir, 'items-ptbr.json'), en = join(dataDir, 'items-en.json')
    if (existsSync(pt) && existsSync(en)) this.bases = loadBaseResolver(JSON.parse(readFileSync(pt, 'utf8')), JSON.parse(readFileSync(en, 'utf8')))
  }

  async evaluateText(text: string): Promise<EvaluationOutcome> {
    if (text.startsWith('Item Class: ')) {
      return { ok: false, error: 'cliente em inglês: ainda sem amostras para testar este formato', skippedLines: [], pobUnsupported: [], mismatches: [], warnings: [] }
    }
    let parsed
    try {
      parsed = parseCtrlC(text, this.dict, this.bases)
    } catch (err) {
      return { ok: false, error: (err as Error).message, skippedLines: [], pobUnsupported: [], mismatches: [], warnings: [] }
    }
    if (!parsed.baseEn && parsed.basePt && this.bases) {
      const r = await resolveBaseByProps(this.engine, parsed, this.bases.candidates(parsed.basePt))
      if (r.en) { parsed.baseEn = r.en; parsed.warnings.push(`base "${parsed.basePt}" reconhecida pelas propriedades: ${r.en}`) }
      else if (r.why) parsed.warnings.push(r.why)
    }
    if (!parsed.baseEn) {
      const msg = parsed.basePt
        ? `base "${parsed.basePt}" sem par em inglês nos dados do trade: o PoB não consegue calcular este item`
        : `não achei a base no nome "${parsed.name ?? '?'}": o PoB não consegue calcular este item`
      return { ok: false, error: msg, skippedLines: [], pobUnsupported: [], mismatches: [], warnings: [msg, ...parsed.warnings], itemName: parsed.name }
    }
    const { raw, skipped } = toPobRaw(parsed)
    try {
      const result = await this.engine.request('compare', { raw, track: this.track })
      if (result.slots.length === 0) {
        return { ok: false, error: 'este item não vai em nenhum slot de equipamento da build', skippedLines: skipped, pobUnsupported: result.item.unsupportedLines, mismatches: [], warnings: parsed.warnings, itemName: parsed.name }
      }
      const props = Array.isArray(result.item.props) ? {} : result.item.props
      return {
        ok: true, evaluation: evaluate(result), skippedLines: skipped, pobUnsupported: result.item.unsupportedLines,
        mismatches: crossCheck(parsed.shown, props), warnings: parsed.warnings, itemName: parsed.name ?? parsed.basePt
      }
    } catch (err) {
      return { ok: false, error: (err as Error).message, skippedLines: skipped, pobUnsupported: [], mismatches: [], warnings: parsed.warnings }
    }
  }
}
