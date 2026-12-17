// Fase 6a: busca o último resumo de hora do Currency Exchange oficial e guarda em cache no PC.
// Um pedido por hora no máximo (o resumo só muda de hora em hora), respeitando 429/Retry-After.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ligaPadrao, ligasDoResumo, tabelaCambio, type CambioNomes, type CambioResumo, type CambioTabela } from '@shared/cambio'

export const CAMBIO_URL = 'https://web.poecdn.com/api/currency-exchange/poe2'

export interface CambioEstado {
  ok: boolean
  erro?: string
  /** quando o app buscou (ms) */
  buscadoEm?: number
  horaIni?: number
  ligas: { liga: string; mercados: number }[]
  ligaPadrao?: string
}

export class Cambio {
  private resumo?: CambioResumo
  private buscadoEm = 0
  private bloqueadoAte = 0
  private erro?: string
  private emCurso?: Promise<void>
  private cacheTabela = new Map<string, CambioTabela>()

  constructor(
    private readonly nomes: CambioNomes,
    private readonly cacheDir: string,
    private readonly userAgent: string,
    private readonly fetchFn: typeof fetch = fetch,
    private readonly agora: () => number = Date.now
  ) {
    try {
      const f = join(cacheDir, 'cambio.json')
      if (existsSync(f)) {
        const c = JSON.parse(readFileSync(f, 'utf8')) as { buscadoEm: number; resumo: CambioResumo }
        if (c?.resumo?.markets) { this.resumo = c.resumo; this.buscadoEm = c.buscadoEm }
      }
    } catch { /* cache estragado: busca de novo */ }
  }

  /** o resumo guardado já é o da última hora fechada? */
  private emDia(): boolean {
    if (!this.resumo) return false
    const horaAtual = Math.floor(this.agora() / 3_600_000) * 3600
    // o resumo da hora H-1 tem next_change_id = H; depois de 10 min sem o novo, tenta de novo
    return this.resumo.next_change_id >= horaAtual || this.agora() - this.buscadoEm < 10 * 60_000
  }

  private async pedir(id: number): Promise<CambioResumo> {
    const r = await this.fetchFn(`${CAMBIO_URL}/${id}`, { headers: { 'User-Agent': this.userAgent, Accept: 'application/json' } })
    if (r.status === 429) {
      const s = Number(r.headers.get('retry-after') ?? '60')
      this.bloqueadoAte = this.agora() + (isFinite(s) ? s : 60) * 1000
      throw new Error(`a GGG pediu para esperar ${isFinite(s) ? s : 60} s (limite de pedidos)`)
    }
    if (!r.ok) throw new Error(`o câmbio oficial respondeu ${r.status}`)
    const j = (await r.json()) as CambioResumo
    if (!j || !Array.isArray(j.markets) || typeof j.next_change_id !== 'number') throw new Error('resposta do câmbio em formato desconhecido')
    return j
  }

  /** Última hora fechada: pede a hora anterior à atual; se ainda não saiu, a de antes. */
  async atualizar(forcar = false): Promise<void> {
    if (this.emCurso) return this.emCurso
    if (!forcar && this.emDia()) return
    if (this.agora() < this.bloqueadoAte) return
    this.emCurso = (async () => {
      try {
        const horaAtual = Math.floor(this.agora() / 3_600_000) * 3600
        let r: CambioResumo | undefined
        for (const id of [horaAtual - 3600, horaAtual - 7200]) {
          const x = await this.pedir(id)
          if (x.markets.length > 0) { r = x; break }
        }
        if (!r) throw new Error('o câmbio oficial ainda não tem o resumo das duas últimas horas')
        this.resumo = r
        this.buscadoEm = this.agora()
        this.erro = undefined
        this.cacheTabela.clear()
        try {
          mkdirSync(this.cacheDir, { recursive: true })
          writeFileSync(join(this.cacheDir, 'cambio.json'), JSON.stringify({ buscadoEm: this.buscadoEm, resumo: r }))
        } catch { /* sem cache em disco: segue com o da memória */ }
      } catch (err) {
        this.erro = (err as Error).message
      } finally {
        this.emCurso = undefined
      }
    })()
    return this.emCurso
  }

  estado(): CambioEstado {
    return {
      ok: !!this.resumo && !this.erro,
      erro: this.erro,
      buscadoEm: this.buscadoEm || undefined,
      horaIni: this.resumo ? this.resumo.next_change_id - 3600 : undefined,
      ligas: this.resumo ? ligasDoResumo(this.resumo) : [],
      ligaPadrao: this.resumo ? ligaPadrao(this.resumo) : undefined
    }
  }

  /** liga vazia = a padrão do resumo */
  tabela(liga?: string): CambioTabela | undefined {
    if (!this.resumo) return undefined
    const l = liga || ligaPadrao(this.resumo)
    if (!l) return undefined
    let t = this.cacheTabela.get(l)
    if (!t) { t = tabelaCambio(this.resumo, l, this.nomes); this.cacheTabela.set(l, t) }
    return t
  }
}
