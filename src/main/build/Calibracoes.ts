// Fase 5: medidas de calibração guardadas no PC (pasta de dados do app). Nada sai daqui.
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { CAMPOS, type ChaveCal, type MedidaCal } from '@shared/calibracao'

const CHAVES = new Set<string>(CAMPOS.map((c) => c.chave))
const MAX = 500
const txt = (v: unknown, n = 300): string | undefined => (typeof v === 'string' && v ? v.slice(0, n) : undefined)

export class Calibracoes {
  constructor(private file: string, private versoes: () => { versaoApp?: string; versaoPob?: string }) {}

  lista(): MedidaCal[] {
    if (!existsSync(this.file)) return []
    try {
      const v = JSON.parse(readFileSync(this.file, 'utf8')) as unknown
      if (Array.isArray(v)) return v as MedidaCal[]
    } catch { /* tratado abaixo */ }
    // arquivo estragado: fica de lado, para não ser gravado por cima
    renameSync(this.file, `${this.file}.estragado-${Date.now()}`)
    return []
  }

  salvar(m: unknown): MedidaCal[] {
    const o = (m && typeof m === 'object' ? m : {}) as Record<string, unknown>
    const linhas = (Array.isArray(o.linhas) ? o.linhas : []).filter((l) => l && CHAVES.has(l.chave) && Number.isFinite(l.app) && Number.isFinite(l.jogo))
      .map((l) => ({ chave: l.chave as ChaveCal, app: l.app as number, jogo: l.jogo as number, bate: l.bate === true, ...(txt(l.suspeita) ? { suspeita: txt(l.suspeita)! } : {}) }))
    if (!linhas.length) throw new Error('digite pelo menos um número do jogo')
    const nova: MedidaCal = { id: randomUUID(), quando: new Date().toISOString(), ...this.versoes(), personagem: txt(o.personagem) ?? 'sem dado',
      nivel: typeof o.nivel === 'number' ? o.nivel : undefined, skill: txt(o.skill), linhas,
      naoLidas: (Array.isArray(o.naoLidas) ? o.naoLidas : []).flatMap((x) => txt(x) ?? []).slice(0, 20) }
    return this.gravar([nova, ...this.lista()].slice(0, MAX))
  }

  apagar(id: unknown): MedidaCal[] { return this.gravar(this.lista().filter((m) => m.id !== id)) }

  private gravar(l: MedidaCal[]): MedidaCal[] {
    const tmp = `${this.file}.tmp`
    writeFileSync(tmp, JSON.stringify(l, null, 1))
    renameSync(tmp, this.file)
    return l
  }
}
