import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import type { FonteGuia } from './Paralelo'

/** O guia que a pessoa segue em paralelo e a habilidade que ela escolheu comparar. */
export interface GuiaGuardado { fonte: FonteGuia; skill?: string }

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
function fonteOk(f: unknown): f is FonteGuia {
  if (!obj(f) || typeof f.nome !== 'string') return false
  if (f.tipo === 'xml') return typeof f.xml === 'string' && !!f.xml
  return f.tipo === 'etapas' && typeof f.escolhida === 'number' && Array.isArray(f.etapas) && f.etapas.length > 0 &&
    f.etapas.every((e) => obj(e) && typeof e.nome === 'string' && obj(e.dados))
}

/** Guia seguido num arquivo só deste computador: sem isto, fechar o app fazia a pessoa abrir e seguir o guia de novo. */
export class GuiaSeguido {
  constructor(private readonly arquivo: string) {}

  /** undefined = nenhum guia (ou o arquivo está estragado: o app abre sem guia) */
  ler(): GuiaGuardado | undefined {
    try {
      const g = JSON.parse(readFileSync(this.arquivo, 'utf8')) as unknown
      if (!obj(g) || !fonteOk(g.fonte)) return undefined
      return { fonte: g.fonte, ...(typeof g.skill === 'string' && g.skill ? { skill: g.skill } : {}) }
    } catch { return undefined }
  }

  /** sem guia = a pessoa parou de seguir: apaga */
  guardar(g?: GuiaGuardado): void {
    if (!g) return rmSync(this.arquivo, { force: true })
    const novo = `${this.arquivo}.novo`
    writeFileSync(novo, JSON.stringify(g), 'utf8')
    renameSync(novo, this.arquivo)
  }
}
