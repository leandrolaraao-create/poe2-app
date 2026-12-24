// Fase 6b: abrir a busca do item no site oficial do trade, no navegador da pessoa.
// O app NÃO consulta o trade: só monta o endereço da página de busca com os filtros e o navegador abre.
// 0.1.89: a GGG passou o trade do PoE2 para o domínio próprio em 18/12/2026 (o antigo devolve 403; conferido em 20/12).
// Página: https://pathofexile2.com/trade/search/poe2/<liga>?q=<busca> (cliente pt: /br/trade/...). API: /api/trade.
// O idioma dos nomes na API vem do cabeçalho Accept-Language (não há mais o subdomínio br.).
// Os ids dos mods são os das listas oficiais do trade (data/trade2/stats-*.json).

export interface FiltroTrade {
  id: string
  /** texto da linha no item, para a tela */
  texto: string
  min?: number
  /** entra na busca desligado (a pessoa liga no site) */
  desligado?: boolean
}

export interface BuscaTrade {
  lang: 'pt' | 'en'
  liga: string
  rarity?: 'NORMAL' | 'MAGIC' | 'RARE' | 'UNIQUE'
  /** nome do único (no idioma do cliente) */
  nome?: string
  /** nome da base (no idioma do cliente) */
  base?: string
  filtros: FiltroTrade[]
}

/** site do trade e a página de busca por idioma */
export const SITE_TRADE = 'https://pathofexile2.com'
export const API_TRADE = `${SITE_TRADE}/api/trade`
export const PAGINA_TRADE: Record<'pt' | 'en', string> = {
  en: `${SITE_TRADE}/trade`,
  pt: `${SITE_TRADE}/br/trade`
}
/** idioma dos nomes (base, único) que a API lê na busca e devolve no fetch */
export const IDIOMA_TRADE: Record<'pt' | 'en', string> = { en: 'en-US,en;q=0.9', pt: 'pt-BR' }

/** Valor mínimo da busca: média dos valores da linha × fração (ex.: 0,8), para baixo. Negativo fica sem mínimo. */
export function minimoBusca(valores: number[], fracao: number): number | undefined {
  if (valores.length === 0) return undefined
  const media = valores.reduce((a, b) => a + b, 0) / valores.length
  if (!(media > 0)) return undefined
  const v = media * fracao
  return v >= 10 ? Math.floor(v) : Math.floor(v * 10) / 10
}

export function consultaTrade(b: BuscaTrade): object {
  const query: Record<string, unknown> = { status: { option: 'online' } }
  if (b.rarity === 'UNIQUE' && b.nome) query.name = b.nome
  if (b.base) query.type = b.base
  if (b.filtros.length) {
    query.stats = [{
      type: 'and',
      filters: b.filtros.map((f) => ({ id: f.id, ...(f.min !== undefined ? { value: { min: f.min } } : {}), disabled: !!f.desligado }))
    }]
  }
  return { query, sort: { price: 'asc' } }
}

export function urlTrade(b: BuscaTrade): string {
  return `${PAGINA_TRADE[b.lang]}/search/poe2/${encodeURIComponent(b.liga)}?q=${encodeURIComponent(JSON.stringify(consultaTrade(b)))}`
}

/** Só abre endereços do trade oficial (proteção do shell.openExternal). */
export function urlTradeValida(u: string): boolean {
  try {
    const x = new URL(u)
    return x.protocol === 'https:' && x.hostname === 'pathofexile2.com' && /^\/(?:br\/)?trade\//.test(x.pathname)
  } catch { return false }
}

// Fase 6c: resultado da consulta do trade (overlay e cartão do item)
export interface Anuncio {
  /** valor pedido (texto do vendedor, sem conversão) */
  valor?: number
  moeda?: string
  /** quando o anúncio foi publicado ou mudado (ISO) */
  publicado?: string
  conta?: string
}

export interface TradeResultado {
  ok: boolean
  erro?: string
  /** quantos itens a busca achou no site */
  total?: number
  anuncios: Anuncio[]
  /** endereço da mesma busca no site (para abrir) */
  url?: string
  /** espere até (ms) antes da próxima consulta, quando o limite pede */
  esperarAte?: number
}

const MOEDA_CURTA: Record<string, string> = { exalted: 'ex', divine: 'div', chaos: 'chaos' }

/** "1 ex · 1 ex · 2 div" (o pedido de cada vendedor, sem converter) */
export function textoAnuncios(a: Anuncio[], max = 10): string {
  return a.slice(0, max).map((x) => (x.valor !== undefined && x.moeda ? `${x.valor.toLocaleString('pt-BR')} ${MOEDA_CURTA[x.moeda] ?? x.moeda}` : 'sem preço')).join(' · ')
}

/** "há 5 min" / "há 3 h" / "há 2 d" */
export function idade(iso: string | undefined, agora = Date.now()): string {
  const t = iso ? Date.parse(iso) : NaN
  if (!isFinite(t)) return 'sem dado'
  const m = Math.max(0, Math.round((agora - t) / 60000))
  return m < 60 ? `há ${m} min` : m < 2880 ? `há ${Math.round(m / 60)} h` : `há ${Math.round(m / 1440)} d`
}
