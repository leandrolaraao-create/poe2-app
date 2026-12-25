import type { BuildSummary, EngineCommands, EnemyType, SkillList } from '@shared/engine'
import type { BuildSource } from '@shared/ipc'
import type { EngineProcess } from '../engine/EngineProcess'
import { decodePobCode } from './pobCode'
import type { BuildGuardada } from './UltimaBuild'

/** Guarda a build atual e de onde ela veio (a tela sempre mostra a origem). */
export class BuildService {
  private source?: BuildSource
  /** XML da última build importada (para carregar num motor separado, ex.: ranking de gemas) */
  lastXml?: string
  /** XML da última importação (para "voltar à build importada" depois de montar) */
  importedXml?: string
  private importedSource?: BuildSource

  /** a build mudou (importar, montar, equipar, voltar): o app guarda para reabrir */
  aoMudar?: () => void

  constructor(private readonly engine: EngineProcess) {}

  /** o que guardar para reabrir o app com a mesma build */
  get guardada(): BuildGuardada | undefined {
    if (!this.lastXml || !this.source) return undefined
    return { xml: this.lastXml, source: this.source, importedXml: this.importedXml, importedSource: this.importedSource }
  }

  /** abre a build guardada da última vez, com a origem e a data que ela tinha */
  async restaurar(g: BuildGuardada): Promise<{ summary: BuildSummary; source: BuildSource }> {
    const summary = await this.engine.request('load_xml', { xml: g.xml, name: 'reaberta', doZero: g.source.kind === 'montada' && g.source.base === 'do zero' })
    this.lastXml = g.xml
    this.source = g.source
    this.importedXml = g.importedXml
    this.importedSource = g.importedSource
    return { summary, source: g.source }
  }

  /** Plano B: código de exportação do PoB colado pelo usuário. */
  async importPobCode(code: string): Promise<{ summary: BuildSummary; source: BuildSource }> {
    const xml = decodePobCode(code)
    const summary = await this.engine.request('load_xml', { xml, name: 'importada' })
    this.lastXml = this.importedXml = xml
    this.source = this.importedSource = { kind: 'codigo-pob', importedAt: new Date().toISOString() }
    this.aoMudar?.()
    return { summary, source: this.source }
  }

  /** Arquivo .xml que o próprio PoB salvou (Ctrl+S): mesmo conteúdo do código, sem copiar e colar. */
  async importPobFile(xml: string, file: string): Promise<{ summary: BuildSummary; source: BuildSource }> {
    const summary = await this.engine.request('load_xml', { xml, name: 'arquivo' })
    this.lastXml = this.importedXml = xml
    this.source = this.importedSource = { kind: 'arquivo-pob', file, importedAt: new Date().toISOString() }
    this.aoMudar?.()
    return { summary, source: this.source }
  }

  /** 0.1.76: arquivo .build do guia (montado pelo from_planner no nível escolhido) como a build da pessoa. */
  async importPlannerXml(xml: string, file: string, level: number): Promise<{ summary: BuildSummary; source: BuildSource }> {
    const summary = await this.engine.request('load_xml', { xml, name: 'guia' })
    this.lastXml = this.importedXml = xml
    this.source = this.importedSource = { kind: 'arquivo-build', file, level, importedAt: new Date().toISOString() }
    this.aoMudar?.()
    return { summary, source: this.source }
  }

  /** Caminho principal: JSON do personagem vindo da API oficial (GET /character/poe2/<nome>). */
  async importCharacterJson(json: string, characterName: string, kind: 'api-ggg' = 'api-ggg'): Promise<{ summary: BuildSummary; source: BuildSource }> {
    const summary = await this.engine.request('load_character_json', { json })
    this.source = this.importedSource = { kind, characterName, importedAt: new Date().toISOString() }
    this.lastXml = this.importedXml = (await this.engine.request('export_xml', {})).xml
    this.aoMudar?.()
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
  async equip(raw: string, slot: string): Promise<BuildSummary> {
    const summary = await this.engine.request('equip', { raw, slot })
    // os motores separados (gemas, árvore, itens automáticos) partem daqui: sem isto usariam o item antigo
    this.lastXml = (await this.engine.request('export_xml', {})).xml
    this.aoMudar?.()
    return summary
  }

  setMainSkill(group: number, active: number): Promise<BuildSummary> {
    return this.engine.request('set_main_skill', { group, active })
  }

  /** fase 12a: build vazia (classe, ascensão, nível) */
  async montarNova(classId: number, ascendClassId: number, level: number, base: string): Promise<{ summary: BuildSummary; source: BuildSource }> {
    const summary = await this.engine.request('new_build', { classId, ascendClassId, level })
    return this.depoisDeMontar(summary, base)
  }

  /** fase 12a: uma mudança na build (gemas, itens, nível): guarda o XML novo para os motores separados */
  async montar<K extends 'set_level' | 'gem_group_set' | 'gem_group_remove' | 'unequip' | 'equip' | 'tree_alloc' | 'tree_dealloc' | 'tree_attr' | 'support_set' | 'item_mold_apply' | 'tree_set' | 'asc_set' | 'buff_set' | 'tree_convert'>(cmd: K, params: EngineCommands[K]['params']): Promise<{ summary: BuildSummary; source: BuildSource }> {
    const summary = (await this.engine.request(cmd, params)) as BuildSummary
    const base = this.source?.kind === 'montada' ? this.source.base : 'editando a build importada'
    return this.depoisDeMontar(summary, base)
  }

  private async depoisDeMontar(summary: BuildSummary, base: string): Promise<{ summary: BuildSummary; source: BuildSource }> {
    this.lastXml = (await this.engine.request('export_xml', {})).xml
    this.source = { kind: 'montada', base, importedAt: new Date().toISOString(), importada: !!this.importedXml }
    this.aoMudar?.()
    return { summary, source: this.source }
  }

  /** volta à última build importada */
  async voltar(): Promise<{ summary: BuildSummary; source: BuildSource }> {
    if (!this.importedXml || !this.importedSource) throw new Error('não há build importada para voltar')
    const summary = await this.engine.request('load_xml', { xml: this.importedXml, name: 'importada' })
    this.lastXml = this.importedXml
    this.source = this.importedSource
    this.aoMudar?.()
    return { summary, source: this.source }
  }

  get currentSource(): BuildSource | undefined {
    return this.source
  }
}
