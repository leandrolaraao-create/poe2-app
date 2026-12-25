// Fase 6c (Leandro 17/12/2026, aceitou o risco 7i): preços do trade oficial no overlay, como o Exiled Exchange 2.
// Endereços FORA da API documentada da GGG (risco 7i, registrado em docs/REGRAS-GGG.md):
//   POST https://pathofexile2.com/api/trade/search/poe2/<liga>   corpo = a mesma busca da 6b -> { id, result: [ids], total }
//   GET  https://pathofexile2.com/api/trade/fetch/<até 10 ids>?query=<id>&realm=poe2 -> anúncios com o preço pedido
// (0.1.89: domínio novo desde 18/12/2026; o antigo www.pathofexile.com/api/trade2 devolve 403.)
// Regras do app: uma consulta (busca + 1 página de 10) por tecla ou clique da pessoa; nunca em segundo plano;
// os cabeçalhos X-Rate-Limit-* e Retry-After mandam: se a próxima consulta passaria de um limite, o app não pede.
import { API_TRADE, consultaTrade, IDIOMA_TRADE, PAGINA_TRADE, type BuscaTrade, type TradeResultado } from '@shared/tradeLink'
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
  /** forma que valeu: soma ponderada ou contagem ("pelo menos N destes") */
  tipo?: 'weight' | 'count'
  /** a busca foi com o login da pessoa no site */
  autenticado?: boolean
  /** o site recusou o login guardado (a busca seguiu sem login) */
  sessaoExpirou?: boolean
  /** a soma mínima (ou a contagem mínima) que valeu depois do ajuste automático */
  minimoFinal?: number
  /** buscas feitas nesta ação (a primeira + ajustes) */
  buscas?: number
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

/** login opcional no site do trade (Leandro 20/12): fetch com o cookie da pessoa, só para o site oficial */
export interface LoginTrade {
  /** fetch com a sessão da pessoa; ausente = sem login */
  fetchComLogin(): Promise<typeof fetch | undefined>
  /** o site recusou o cookie: parar de mandar */
  expirou(): void
}

/** o que se manda ao site numa ação: com login (soma completa) e sem login (as formas que o site aceita sem login) */
export interface CorposBusca {
  comLogin: Record<string, unknown>[]
  semLogin: Record<string, unknown>[]
}

type RespBusca = { id?: string; result?: string[]; total?: number; error?: { message?: string } }
type Pedido = { status: number; j: RespBusca; erro?: string }

const ESPERA_MAX = 5000
/** ajuste da soma mínima: até 5 buscas na ação; 10.000+ = o site cortou a lista (Guia do Exilado, trade-upgrade.cjs) */
const PASSOS_AJUSTE = 5
const DEMAIS = 10000

/** soma ponderada do anúncio ("Sum: 12.3" nos pseudo mods da busca por peso) */
export function somaDoAnuncio(a: AnuncioTrade | undefined): number | undefined {
  const pm = (a?.item as { pseudoMods?: (string | { description?: string })[] } | undefined)?.pseudoMods?.[0]
  const t = typeof pm === 'string' ? pm : pm?.description ?? ''
  const m = /Sum:\s*([+-]?\d+(?:\.\d+)?)/.exec(t)
  return m ? Number(m[1]) : undefined
}

export class TradeApi {
  private emCurso = false
  private fila: Promise<unknown> = Promise.resolve()
  readonly limite: LimiteTrade
  constructor(private readonly userAgent: string, private readonly fetchFn: typeof fetch = fetch, private readonly agora: () => number = Date.now, private readonly login?: LoginTrade) {
    this.limite = new LimiteTrade(agora)
  }

  private async esperar(pedidos: number): Promise<boolean> {
    const ms = this.limite.espera(pedidos)
    if (ms > ESPERA_MAX) return false
    if (ms > 0) await new Promise((r) => setTimeout(r, ms))
    return true
  }

  /**
   * Fase 11: uma ação da pessoa = uma busca por peso e os anúncios em páginas de 10, até `max`. Na mesma ação, como o
   * Guia do Exilado: (1) com login, a soma completa; o site recusou o login = segue sem login; (2) busca recusada por
   * ser complexa = a forma seguinte; (3) ajuste da soma mínima: poucos resultados = metade do mínimo; 10.000+ = o
   * mínimo sobe até a metade do caminho para a maior soma; contagem com poucos = 1 a menos. Antes de cada pedido o
   * limite do site manda: até 5 s o app espera; mais que isso, para e devolve o que já tem. Mods sempre em inglês.
   */
  buscarPorPeso(liga: string, corpos: CorposBusca, max = 100, ajustar = true, aoPegar?: (n: number, de: number) => void): Promise<BuscaPesoResultado> {
    const busca = this.buscarPorPesoAgora(liga, corpos, max, ajustar, aoPegar)
    // o item copiado durante a busca espera ela acabar
    this.fila = Promise.all([this.fila, busca])
    return busca
  }

  private async buscarPorPesoAgora(liga: string, corpos: CorposBusca, max: number, ajustar: boolean, aoPegar?: (n: number, de: number) => void): Promise<BuscaPesoResultado> {
    if (this.emCurso) return { ok: false, erro: 'uma consulta já está em andamento', anuncios: [] }
    const espera = this.limite.espera(2)
    if (espera > 0) return { ok: false, erro: `limite de pedidos do trade: espere ${Math.ceil(espera / 1000)} s`, anuncios: [], esperarAte: this.agora() + espera }
    this.emCurso = true
    try {
      let f = this.login && corpos.comLogin.length ? await this.login.fetchComLogin().catch(() => undefined) : undefined
      let sessaoExpirou = false
      let buscas = 0
      const headers = { 'User-Agent': this.userAgent, Accept: 'application/json', 'Content-Type': 'application/json', 'Accept-Language': IDIOMA_TRADE.en }
      const buscar = async (corpo: Record<string, unknown>): Promise<Pedido> => {
        buscas++
        const r = await (f ?? this.fetchFn)(`${API_TRADE}/search/poe2/${encodeURIComponent(liga)}`, { method: 'POST', headers, body: JSON.stringify(corpo), ...(f ? { credentials: 'include' as const } : {}) })
        this.limite.ler(r.headers)
        const j = (await r.json().catch(() => ({}))) as RespBusca
        return { status: r.status, j, erro: r.ok && j.id ? undefined : `o trade respondeu ${r.status}${j.error?.message ? `: ${j.error.message}` : ''}` }
      }
      const complexa = (p: Pedido) => p.status === 400 && /too complex|complexity|exceeds|too many/i.test(p.j.error?.message ?? '')
      const loginRecusado = (p: Pedido) => p.status === 401 || p.status === 403 || /log(?:ging|ged)? ?in/i.test(p.j.error?.message ?? '') && p.status !== 400
      // 1) a primeira forma que o site aceita (com login, depois sem)
      const tentar = async (lista: Record<string, unknown>[]): Promise<{ p: Pedido; corpo: Record<string, unknown>; i: number } | { falha: Pedido | string }> => {
        let ultimo: Pedido | undefined
        for (let i = 0; i < lista.length; i++) {
          if (i > 0 && !(await this.esperar(1))) return { falha: 'o site recusou a busca (complexa demais) e o limite de pedidos não deixa tentar a forma mais simples agora' }
          const p = await buscar(lista[i]!)
          if (p.status === 429) return { falha: 'limite de pedidos do trade: o site pediu para esperar' }
          if (!p.erro) return { p, corpo: lista[i]!, i }
          ultimo = p
          if (!complexa(p)) break
        }
        return { falha: ultimo ?? 'sem resposta' }
      }
      let achou = f ? await tentar(corpos.comLogin) : undefined
      if (achou && 'falha' in achou && typeof achou.falha !== 'string' && loginRecusado(achou.falha)) { this.login?.expirou(); sessaoExpirou = true }
      if (!achou || 'falha' in achou) {
        f = undefined
        if (achou && !(await this.esperar(1))) return { ok: false, erro: 'limite de pedidos do trade: espere um pouco', anuncios: [], sessaoExpirou }
        achou = await tentar(corpos.semLogin)
      }
      if ('falha' in achou) {
        const x = achou.falha
        return { ok: false, erro: typeof x === 'string' ? x : x.erro, anuncios: [], sessaoExpirou, buscas, esperarAte: typeof x === 'string' && x.startsWith('limite') ? this.agora() + this.limite.espera(2) : undefined }
      }
      let { p, corpo } = achou
      // 2) ajuste do mínimo, na mesma ação
      const pegar = async (ids: string[], id: string, ate: number, ja: AnuncioTrade[] = []): Promise<{ anuncios: AnuncioTrade[]; parcial?: string }> => {
        const out = [...ja]
        const vistos = new Set(out.map((a) => a.id))
        const resto = ids.filter((x) => !vistos.has(x)).slice(0, Math.max(0, ate - out.length))
        for (let i = 0; i < resto.length; i += 10) {
          if (!(await this.esperar(1))) return { anuncios: out, parcial: `o site pediu mais de ${ESPERA_MAX / 1000} s de espera` }
          const r2 = await (f ?? this.fetchFn)(`${API_TRADE}/fetch/${resto.slice(i, i + 10).join(',')}?query=${encodeURIComponent(id)}&realm=poe2`, { headers, ...(f ? { credentials: 'include' as const } : {}) })
          this.limite.ler(r2.headers)
          if (!r2.ok) return { anuncios: out, parcial: `o trade respondeu ${r2.status}` }
          const j2 = (await r2.json().catch(() => ({}))) as { result?: (AnuncioTrade | null)[] }
          for (const x of j2.result ?? []) if (x && !vistos.has(x.id)) { vistos.add(x.id); out.push(x) }
          aoPegar?.(out.length, Math.min(ate, ids.length))
        }
        return { anuncios: out }
      }
      let largo: { id: string; ids: string[]; anuncios: AnuncioTrade[] } | undefined
      const grupo = () => (corpo.query as { stats: { type: string; value?: { min?: number } }[] }).stats[0]!
      const comMin = (min: number): Record<string, unknown> => {
        const c = structuredClone(corpo) as { query: { stats: { value?: { min?: number } }[] } }
        c.query.stats[0]!.value = { ...c.query.stats[0]!.value, min }
        return c as unknown as Record<string, unknown>
      }
      if (ajustar) {
        for (let passo = 1; passo < PASSOS_AJUSTE; passo++) {
          const total = p.j.total ?? 0
          const g = grupo()
          const min = Number(g.value?.min) || 0
          let novo: number | undefined
          if (g.type === 'weight') {
            if (total >= max && total < DEMAIS) break
            if (total < max) { if (min <= 0.5) break; novo = min / 2 } else {
              if (!(p.j.result?.length)) break
              const top = await pegar(p.j.result, p.j.id!, 10)
              largo = { id: p.j.id!, ids: p.j.result, anuncios: top.anuncios }
              const maior = somaDoAnuncio(top.anuncios[0])
              if (top.parcial || !(maior !== undefined && maior > min)) break
              novo = (maior + min) / 2
            }
          } else if (g.type === 'count') {
            if (total >= Math.min(20, max) || min <= 1) break
            novo = min - 1
          } else break
          if (!(await this.esperar(1))) break
          const q = await buscar(comMin(novo))
          if (q.erro) break
          corpo = comMin(novo); p = q
          if (g.type === 'weight' && total < max && (q.j.total ?? 0) >= max) break
        }
      }
      // 3) os anúncios (com os do passo "largo" para completar quando a busca final deu menos)
      let pg = await pegar(p.j.result ?? [], p.j.id!, max)
      if (largo && pg.anuncios.length < max && !pg.parcial) {
        const juntos = [...pg.anuncios, ...largo.anuncios.filter((a) => !pg.anuncios.some((b) => b.id === a.id))].slice(0, max)
        pg = await pegar(largo.ids, largo.id, max, juntos)
      }
      const res: BuscaPesoResultado = {
        ok: true, usada: achou.i, tipo: grupo().type === 'count' ? 'count' : 'weight', autenticado: !!f, sessaoExpirou, total: p.j.total, id: p.j.id, anuncios: pg.anuncios,
        minimoFinal: Number(grupo().value?.min) || undefined, buscas
      }
      if (pg.parcial) res.parcial = { pegos: pg.anuncios.length, ids: Math.min(max, p.j.result?.length ?? 0), motivo: pg.parcial }
      return res
    } catch (err) {
      return { ok: false, erro: `sem resposta do trade: ${(err as Error).message}`, anuncios: [] }
    } finally {
      this.emCurso = false
    }
  }

  /** Uma consulta: busca + primeira página (até 10 anúncios). Itens copiados em seguida esperam a vez, um por um. */
  consultar(b: BuscaTrade): Promise<TradeResultado> {
    const vez = this.fila.then(() => this.consultarAgora(b))
    this.fila = vez
    return vez
  }

  private async consultarAgora(b: BuscaTrade): Promise<TradeResultado> {
    if (this.emCurso) return { ok: false, erro: 'uma consulta já está em andamento', anuncios: [] }
    const espera = this.limite.espera(2)
    if (espera > 0) return { ok: false, erro: `limite de pedidos do trade: espere ${Math.ceil(espera / 1000)} s`, anuncios: [], esperarAte: this.agora() + espera }
    this.emCurso = true
    const headers = { 'User-Agent': this.userAgent, Accept: 'application/json', 'Content-Type': 'application/json', 'Accept-Language': IDIOMA_TRADE[b.lang] }
    try {
      const r1 = await this.fetchFn(`${API_TRADE}/search/poe2/${encodeURIComponent(b.liga)}`, { method: 'POST', headers, body: JSON.stringify(consultaTrade(b)) })
      this.limite.ler(r1.headers)
      if (r1.status === 429) return { ok: false, erro: 'limite de pedidos do trade: o site pediu para esperar', anuncios: [], esperarAte: this.agora() + this.limite.espera(2) }
      const j1 = (await r1.json().catch(() => ({}))) as { id?: string; result?: string[]; total?: number; error?: { message?: string } }
      if (!r1.ok || !j1.id) return { ok: false, erro: `o trade respondeu ${r1.status}${j1.error?.message ? `: ${j1.error.message}` : ''}`, anuncios: [] }
      const url = `${PAGINA_TRADE[b.lang]}/search/poe2/${encodeURIComponent(b.liga)}/${j1.id}`
      const ids = (j1.result ?? []).slice(0, 10)
      if (ids.length === 0) return { ok: true, total: j1.total ?? 0, anuncios: [], url }
      const r2 = await this.fetchFn(`${API_TRADE}/fetch/${ids.join(',')}?query=${encodeURIComponent(j1.id)}&realm=poe2`, { headers })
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
