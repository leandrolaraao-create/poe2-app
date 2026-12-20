// Fase 6c (Leandro 17/12/2026, aceitou o risco 7i): preços do trade oficial no overlay, como o Exiled Exchange 2.
// Endereços FORA da API documentada da GGG (risco 7i, registrado em docs/REGRAS-GGG.md):
//   POST <site>/api/trade2/search/poe2/<liga>   corpo = a mesma busca da 6b -> { id, result: [ids], total }
//   GET  <site>/api/trade2/fetch/<até 10 ids>?query=<id>&realm=poe2 -> anúncios com o preço pedido
// Regras do app: uma consulta (busca + 1 página de 10) por tecla ou clique da pessoa; nunca em segundo plano;
// os cabeçalhos X-Rate-Limit-* e Retry-After mandam: se a próxima consulta passaria de um limite, o app não pede.
import { consultaTrade, SITE_TRADE, type BuscaTrade, type TradeResultado } from '@shared/tradeLink'
import type { AnuncioTrade } from '@shared/compraAlvo'

export interface BuscaPesoResultado {
  ok: boolean
  erro?: string
  total?: number
  /** id da busca no site (para abrir a mesma busca) */
  id?: string
  anuncios: AnuncioTrade[]
  /** qual forma da busca o site aceitou (0 = a primeira) */
  usada?: number
  /** parou antes do pedido (limite do site): quantos ids a busca deu */
  parcial?: { pegos: number; ids: number; motivo: string }
  esperarAte?: number
}

/** "5:10:60,15:60:300" -> [[5,10,60],[15,60,300]] (máximo, janela em s, castigo em s) */
export function regrasLimite(h: string | null): number[][] {
  if (!h) return []
  return h.split(',').map((r) => r.split(':').map(Number)).filter((r) => r.length >= 3 && r.every((x) => isFinite(x)))
}

/**
 * Limite do site: guarda a última regra e o estado de cada janela por grupo (Ip, Account...). Antes de pedir, cada
 * janela precisa ter folga para os pedidos da consulta (2). Castigo ativo (3º número do estado) = esperar.
 */
export class LimiteTrade {
  private grupos = new Map<string, { regras: number[][]; estado: number[][]; em: number }>()
  private bloqueadoAte = 0
  constructor(private readonly agora: () => number = Date.now) {}

  ler(h: Headers): void {
    const nomes = (h.get('x-rate-limit-rules') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
    for (const n of nomes) {
      const regras = regrasLimite(h.get(`x-rate-limit-${n.toLowerCase()}`))
      const estado = regrasLimite(h.get(`x-rate-limit-${n.toLowerCase()}-state`))
      if (regras.length) this.grupos.set(n, { regras, estado, em: this.agora() })
      for (const e of estado) if (e[2]! > 0) this.bloqueadoAte = Math.max(this.bloqueadoAte, this.agora() + e[2]! * 1000)
    }
    const ra = Number(h.get('retry-after'))
    if (isFinite(ra) && ra > 0) this.bloqueadoAte = Math.max(this.bloqueadoAte, this.agora() + ra * 1000)
  }

  /** ms até poder fazer `pedidos` pedidos; 0 = pode já */
  espera(pedidos: number): number {
    const t = this.agora()
    let ms = Math.max(0, this.bloqueadoAte - t)
    for (const g of this.grupos.values()) {
      g.regras.forEach((r, i) => {
        const [max, janela] = r as [number, number]
        const usados = g.estado[i]?.[0] ?? 0
        const passou = t - g.em
        // a contagem da janela vale até ela acabar (conta pelo pior caso: todos os pedidos no fim da janela)
        if (usados + pedidos > max && passou < janela * 1000) ms = Math.max(ms, janela * 1000 - passou)
      })
    }
    return ms
  }
}

export class TradeApi {
  private emCurso = false
  readonly limite: LimiteTrade
  constructor(private readonly userAgent: string, private readonly fetchFn: typeof fetch = fetch, private readonly agora: () => number = Date.now) {
    this.limite = new LimiteTrade(agora)
  }

  /**
   * Fase 11: uma busca por peso (soma ponderada) e os anúncios em páginas de 10, até `max`. Uma ação da pessoa = uma
   * busca. Sempre no site em inglês (o PoB só lê os mods em inglês). Antes de cada página, o limite do site manda: até
   * 5 s de espera o app espera; mais que isso, para e devolve o que já pegou.
   */
  async buscarPorPeso(liga: string, corpos: Record<string, unknown>[], max = 100, aoPegar?: (n: number, de: number) => void): Promise<BuscaPesoResultado> {
    if (this.emCurso) return { ok: false, erro: 'uma consulta já está em andamento', anuncios: [] }
    const espera = this.limite.espera(2)
    if (espera > 0) return { ok: false, erro: `limite de pedidos do trade: espere ${Math.ceil(espera / 1000)} s`, anuncios: [], esperarAte: this.agora() + espera }
    this.emCurso = true
    const site = SITE_TRADE.en
    const headers = { 'User-Agent': this.userAgent, Accept: 'application/json', 'Content-Type': 'application/json' }
    try {
      // a busca recusada por ser complexa demais (400) vai de novo na forma seguinte da lista, se o limite deixar
      let j1: { id?: string; result?: string[]; total?: number; error?: { message?: string } } = {}
      let usada = 0
      for (; usada < corpos.length; usada++) {
        if (usada > 0 && this.limite.espera(2) > 0) return { ok: false, erro: 'o site recusou a busca (complexa demais) e o limite de pedidos não deixa tentar a forma mais simples agora', anuncios: [] }
        const r1 = await this.fetchFn(`${site}/api/trade2/search/poe2/${encodeURIComponent(liga)}`, { method: 'POST', headers, body: JSON.stringify(corpos[usada]) })
        this.limite.ler(r1.headers)
        if (r1.status === 429) return { ok: false, erro: 'limite de pedidos do trade: o site pediu para esperar', anuncios: [], esperarAte: this.agora() + this.limite.espera(2) }
        j1 = (await r1.json().catch(() => ({}))) as typeof j1
        if (r1.ok && j1.id) break
        const complexa = r1.status === 400 && /too complex|complexity|exceeds|too many/i.test(j1.error?.message ?? '')
        if (!complexa || usada === corpos.length - 1) return { ok: false, erro: `o trade respondeu ${r1.status}${j1.error?.message ? `: ${j1.error.message}` : ''}`, anuncios: [] }
      }
      if (!j1.id) return { ok: false, erro: 'o trade não devolveu a busca', anuncios: [] }
      const ids = (j1.result ?? []).slice(0, max)
      const anuncios: AnuncioTrade[] = []
      for (let i = 0; i < ids.length; i += 10) {
        let ms = this.limite.espera(1)
        if (ms > 5000) return { ok: true, usada, total: j1.total, id: j1.id, anuncios, parcial: { pegos: anuncios.length, ids: ids.length, motivo: `o site pediu ${Math.ceil(ms / 1000)} s de espera` } }
        if (ms > 0) await new Promise((r) => setTimeout(r, ms))
        const r2 = await this.fetchFn(`${site}/api/trade2/fetch/${ids.slice(i, i + 10).join(',')}?query=${encodeURIComponent(j1.id)}&realm=poe2`, { headers })
        this.limite.ler(r2.headers)
        if (!r2.ok) {
          return { ok: anuncios.length > 0, usada, erro: anuncios.length ? undefined : `o trade respondeu ${r2.status} ao buscar os anúncios`, total: j1.total, id: j1.id, anuncios, parcial: { pegos: anuncios.length, ids: ids.length, motivo: `o trade respondeu ${r2.status}` } }
        }
        const j2 = (await r2.json().catch(() => ({}))) as { result?: (AnuncioTrade | null)[] }
        for (const x of j2.result ?? []) if (x) anuncios.push(x)
        aoPegar?.(anuncios.length, ids.length)
      }
      return { ok: true, usada, total: j1.total, id: j1.id, anuncios }
    } catch (err) {
      return { ok: false, erro: `sem resposta do trade: ${(err as Error).message}`, anuncios: [] }
    } finally {
      this.emCurso = false
    }
  }

  /** Uma consulta: busca + primeira página (até 10 anúncios). */
  async consultar(b: BuscaTrade): Promise<TradeResultado> {
    if (this.emCurso) return { ok: false, erro: 'uma consulta já está em andamento', anuncios: [] }
    const espera = this.limite.espera(2)
    if (espera > 0) return { ok: false, erro: `limite de pedidos do trade: espere ${Math.ceil(espera / 1000)} s`, anuncios: [], esperarAte: this.agora() + espera }
    this.emCurso = true
    const site = SITE_TRADE[b.lang]
    const headers = { 'User-Agent': this.userAgent, Accept: 'application/json', 'Content-Type': 'application/json' }
    try {
      const r1 = await this.fetchFn(`${site}/api/trade2/search/poe2/${encodeURIComponent(b.liga)}`, { method: 'POST', headers, body: JSON.stringify(consultaTrade(b)) })
      this.limite.ler(r1.headers)
      if (r1.status === 429) return { ok: false, erro: 'limite de pedidos do trade: o site pediu para esperar', anuncios: [], esperarAte: this.agora() + this.limite.espera(2) }
      const j1 = (await r1.json().catch(() => ({}))) as { id?: string; result?: string[]; total?: number; error?: { message?: string } }
      if (!r1.ok || !j1.id) return { ok: false, erro: `o trade respondeu ${r1.status}${j1.error?.message ? `: ${j1.error.message}` : ''}`, anuncios: [] }
      const url = `${site}/trade2/search/poe2/${encodeURIComponent(b.liga)}/${j1.id}`
      const ids = (j1.result ?? []).slice(0, 10)
      if (ids.length === 0) return { ok: true, total: j1.total ?? 0, anuncios: [], url }
      const r2 = await this.fetchFn(`${site}/api/trade2/fetch/${ids.join(',')}?query=${encodeURIComponent(j1.id)}&realm=poe2`, { headers })
      this.limite.ler(r2.headers)
      const j2 = (await r2.json().catch(() => ({}))) as { result?: ({ listing?: { indexed?: string; account?: { name?: string }; price?: { amount?: number; currency?: string } } } | null)[] }
      if (!r2.ok) return { ok: false, erro: `o trade respondeu ${r2.status} ao buscar os anúncios`, total: j1.total, anuncios: [], url }
      const anuncios = (j2.result ?? []).filter(Boolean).map((x) => ({
        valor: x!.listing?.price?.amount, moeda: x!.listing?.price?.currency, publicado: x!.listing?.indexed, conta: x!.listing?.account?.name
      }))
      return { ok: true, total: j1.total, anuncios, url }
    } catch (err) {
      return { ok: false, erro: `sem resposta do trade: ${(err as Error).message}`, anuncios: [] }
    } finally {
      this.emCurso = false
    }
  }
}
