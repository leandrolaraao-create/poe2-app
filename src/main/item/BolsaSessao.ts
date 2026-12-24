// Fase 7: os itens avaliados na sessão e o destino de cada um. As respostas chegam em tempos diferentes (a sua build,
// a referência, a base, o preço); a cada uma, o destino é decidido de novo.
import { agruparBolsa, decidirDestino, type EntradaBolsa, type GrupoBolsa, type ItemBolsa, type MinimoVenda } from '@shared/bolsa'
import type { CambioTabela } from '@shared/cambio'
import { SLOT_PT } from '@shared/sealFormat'

export interface BolsaDeps {
  minimo: () => MinimoVenda
  cambio: () => CambioTabela | undefined
  /** o destino de um item mudou (ou ele entrou) */
  mudou: (key: string, item: ItemBolsa) => void
}

export class BolsaSessao {
  static readonly MAX = 60 // a bolsa do jogo tem 12 × 5 casas
  private entradas = new Map<string, EntradaBolsa>()
  constructor(private readonly d: BolsaDeps) {}

  /** item avaliado (de novo = substitui); os mais antigos saem quando passa do máximo */
  por(e: EntradaBolsa): void {
    this.entradas.delete(e.key)
    this.entradas.set(e.key, e)
    for (const k of this.entradas.keys()) { if (this.entradas.size <= BolsaSessao.MAX) break; this.entradas.delete(k) }
    this.d.mudou(e.key, this.decidir(e))
  }

  /** chegou uma resposta; item que já saiu da lista é ignorado */
  atualizar(key: string, parcial: Partial<Omit<EntradaBolsa, 'key'>>): void {
    const e = this.entradas.get(key)
    if (!e) return
    Object.assign(e, parcial)
    this.d.mudou(key, this.decidir(e))
  }

  private decidir(e: EntradaBolsa): ItemBolsa { return decidirDestino(e, this.d.minimo(), this.d.cambio(), (s) => SLOT_PT[s] ?? s) }

  item(key: string): ItemBolsa | undefined { const e = this.entradas.get(key); return e && this.decidir(e) }
  chaves(): string[] { return [...this.entradas.keys()] }
  lista(): ItemBolsa[] { return [...this.entradas.values()].map((e) => this.decidir(e)) }
  grupos(): GrupoBolsa[] { return agruparBolsa(this.lista()) }
  tirar(keys: string[]): void { for (const k of keys) this.entradas.delete(k) }
  limpar(): void { this.entradas.clear() }
}
