import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { EngineProcess } from '../engine/EngineProcess'
import { evaluate, type ItemEvaluation } from '@shared/evaluate'
import { ModDictionary, type TradeStatsFile } from './modDictionary'
import { parseCtrlC, toPobRaw, type BaseResolver, type ParsedLine } from './ctrlc'
import { loadBaseResolver } from './baseNames'

export interface EvaluationOutcome {
  ok: boolean
  /** mensagem para o selo quando não deu para avaliar */
  error?: string
  evaluation?: ItemEvaluation
  /** linhas do item que não entraram na conta (sem tradução ou ambíguas) */
  skippedLines: ParsedLine[]
  warnings: string[]
}

/** Ctrl+C -> PoB -> avaliação. Um pedido de cada vez (a tecla já garante isso). */
export class ItemEvaluator {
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
      return { ok: false, error: 'cliente em inglês: ainda sem amostras para testar este formato', skippedLines: [], warnings: [] }
    }
    let parsed
    try {
      parsed = parseCtrlC(text, this.dict, this.bases)
    } catch (err) {
      return { ok: false, error: (err as Error).message, skippedLines: [], warnings: [] }
    }
    if (!parsed.baseEn) return { ok: false, error: parsed.warnings[0], skippedLines: [], warnings: parsed.warnings }
    const { raw, skipped } = toPobRaw(parsed)
    try {
      const result = await this.engine.request('compare', { raw })
      if (result.slots.length === 0) {
        return { ok: false, error: 'este item não vai em nenhum slot de equipamento da build', skippedLines: skipped, warnings: parsed.warnings }
      }
      return { ok: true, evaluation: evaluate(result), skippedLines: skipped, warnings: parsed.warnings }
    } catch (err) {
      return { ok: false, error: (err as Error).message, skippedLines: skipped, warnings: parsed.warnings }
    }
  }
}
