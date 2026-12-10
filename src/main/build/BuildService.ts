import type { BuildSummary, EnemyType, SkillList } from '@shared/engine'
import type { BuildSource } from '@shared/ipc'
import type { EngineProcess } from '../engine/EngineProcess'
import { decodePobCode } from './pobCode'

/** Guarda a build atual e de onde ela veio (a tela sempre mostra a origem). */
export class BuildService {
  private source?: BuildSource
  /** XML da última build importada (para carregar num motor separado, ex.: ranking de gemas) */
  lastXml?: string

  constructor(private readonly engine: EngineProcess) {}

  /** Plano B: código de exportação do PoB colado pelo usuário. */
  async importPobCode(code: string): Promise<{ summary: BuildSummary; source: BuildSource }> {
    const xml = decodePobCode(code)
    const summary = await this.engine.request('load_xml', { xml, name: 'importada' })
    this.lastXml = xml
    this.source = { kind: 'codigo-pob', importedAt: new Date().toISOString() }
    return { summary, source: this.source }
  }

  /** Arquivo .xml que o próprio PoB salvou (Ctrl+S): mesmo conteúdo do código, sem copiar e colar. */
  async importPobFile(xml: string, file: string): Promise<{ summary: BuildSummary; source: BuildSource }> {
    const summary = await this.engine.request('load_xml', { xml, name: 'arquivo' })
    this.lastXml = xml
    this.source = { kind: 'arquivo-pob', file, importedAt: new Date().toISOString() }
    return { summary, source: this.source }
  }

  /** Caminho principal: JSON do personagem vindo da API oficial (GET /character/poe2/<nome>). */
  async importCharacterJson(json: string, characterName: string, kind: 'api-ggg' = 'api-ggg'): Promise<{ summary: BuildSummary; source: BuildSource }> {
    const summary = await this.engine.request('load_character_json', { json })
    this.source = { kind, characterName, importedAt: new Date().toISOString() }
    return { summary, source: this.source }
  }

  skills(): Promise<SkillList> {
    return this.engine.request('skills')
  }

  /** Penalidade de resistência da config do PoB. null = a que veio no código. */
  setResistPenalty(value: number | null): Promise<BuildSummary> {
    return this.engine.request('set_config', { name: 'resistancePenalty', value })
  }

  /** fase 3: alvo das contas; null = o do código do PoB */
  setEnemyType(value: EnemyType | null): Promise<BuildSummary> {
    return this.engine.request('set_config', { name: 'enemyIsBoss', value })
  }

  /** fase 4a: "Acabei de equipar" (vale até a próxima importação) */
  equip(raw: string, slot: string): Promise<BuildSummary> {
    return this.engine.request('equip', { raw, slot })
  }

  setMainSkill(group: number, active: number): Promise<BuildSummary> {
    return this.engine.request('set_main_skill', { group, active })
  }

  get currentSource(): BuildSource | undefined {
    return this.source
  }
}
