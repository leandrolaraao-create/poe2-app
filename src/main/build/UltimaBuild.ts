import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import type { BuildSource } from '@shared/ipc'

/** O que o app precisa para abrir de novo com a mesma build (importada, colada, do guia ou montada aqui). */
export interface BuildGuardada {
  xml: string
  source: BuildSource
  importedXml?: string
  importedSource?: BuildSource
}

const TIPOS = ['codigo-pob', 'api-ggg', 'arquivo-pob', 'arquivo-build', 'montada']
const origemOk = (s: unknown): s is BuildSource => !!s && typeof s === 'object' && TIPOS.includes((s as BuildSource).kind)

/** Última build do app num arquivo só deste computador: sem isto, fechar o app perdia a build colada ou montada. */
export class UltimaBuild {
  constructor(private readonly arquivo: string) {}

  /** undefined = não há (ou o arquivo está estragado: o app abre sem build, como na primeira vez) */
  ler(): BuildGuardada | undefined {
    try {
      const g = JSON.parse(readFileSync(this.arquivo, 'utf8')) as BuildGuardada
      if (typeof g?.xml !== 'string' || !g.xml || !origemOk(g.source)) return undefined
      const temImportada = typeof g.importedXml === 'string' && origemOk(g.importedSource)
      return { xml: g.xml, source: g.source, ...(temImportada ? { importedXml: g.importedXml, importedSource: g.importedSource } : {}) }
    } catch { return undefined }
  }

  guardar(g: BuildGuardada): void {
    // grava ao lado e troca: o app fechado no meio não deixa um arquivo pela metade
    const novo = `${this.arquivo}.novo`
    writeFileSync(novo, JSON.stringify(g), 'utf8')
    renameSync(novo, this.arquivo)
  }
}
