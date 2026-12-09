import { createHash, randomBytes } from 'node:crypto'

// Login oficial da GGG (doc: pathofexile.com/developer/docs/authorization, conferida em 08/12/2026).
// App desktop = cliente público: só "Authorization Code com PKCE", code_challenge_method = S256,
// redirect local (ex.: http://127.0.0.1:8080/callback). Token de acesso dura 10 h; refresh, 7 dias.
// ATENÇÃO: em 08/12/2026 a página da GGG diz "We are currently unable to process new applications".
// Sem client_id registrado este módulo fica desligado e o app usa o código do PoB colado.

export const GGG_AUTHORIZE_URL = 'https://www.pathofexile.com/oauth/authorize'
export const GGG_TOKEN_URL = 'https://www.pathofexile.com/oauth/token'
export const GGG_API_URL = 'https://api.pathofexile.com'
export const SCOPE_CHARACTERS = 'account:characters'

export interface OAuthConfig {
  clientId: string
  redirectUri: string
  /** versão do app, para o User-Agent exigido pela GGG */
  appVersion: string
  /** contato exigido no User-Agent; vem da configuração, nunca inventado */
  contact: string
}

export interface Pkce {
  verifier: string
  challenge: string
}

const b64url = (buf: Buffer): string => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export function createPkce(): Pkce {
  const verifier = b64url(randomBytes(32))
  return { verifier, challenge: pkceChallenge(verifier) }
}

export function pkceChallenge(verifier: string): string {
  return b64url(createHash('sha256').update(verifier).digest())
}

export function createState(): string {
  return b64url(randomBytes(16))
}

export function buildAuthorizeUrl(cfg: OAuthConfig, pkce: Pkce, state: string): string {
  const u = new URL(GGG_AUTHORIZE_URL)
  u.searchParams.set('client_id', cfg.clientId)
  u.searchParams.set('response_type', 'code')
  u.searchParams.set('scope', SCOPE_CHARACTERS)
  u.searchParams.set('state', state)
  u.searchParams.set('redirect_uri', cfg.redirectUri)
  u.searchParams.set('code_challenge', pkce.challenge)
  u.searchParams.set('code_challenge_method', 'S256')
  return u.toString()
}

/** Formato pedido pela GGG: "OAuth {clientId}/{version} (contact: {contact})". */
export function userAgent(cfg: OAuthConfig): string {
  return `OAuth ${cfg.clientId}/${cfg.appVersion} (contact: ${cfg.contact})`
}

export interface TokenSet {
  accessToken: string
  refreshToken?: string
  /** epoch em ms */
  expiresAt: number
  scope: string
}

type FetchFn = typeof fetch

export class GggApiError extends Error {
  constructor(message: string, readonly status?: number, readonly retryAfterSeconds?: number) {
    super(message)
  }
}

async function postToken(cfg: OAuthConfig, body: Record<string, string>, fetchFn: FetchFn): Promise<TokenSet> {
  const res = await fetchFn(GGG_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': userAgent(cfg) },
    body: new URLSearchParams(body).toString()
  })
  if (!res.ok) throw new GggApiError(`login da GGG recusado (HTTP ${res.status})`, res.status)
  const j = (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number; scope: string }
  return { accessToken: j.access_token, refreshToken: j.refresh_token, expiresAt: Date.now() + j.expires_in * 1000, scope: j.scope }
}

export function exchangeCode(cfg: OAuthConfig, code: string, verifier: string, fetchFn: FetchFn = fetch): Promise<TokenSet> {
  return postToken(cfg, {
    client_id: cfg.clientId,
    grant_type: 'authorization_code',
    code,
    redirect_uri: cfg.redirectUri,
    scope: SCOPE_CHARACTERS,
    code_verifier: verifier
  }, fetchFn)
}

export function refreshTokens(cfg: OAuthConfig, refreshToken: string, fetchFn: FetchFn = fetch): Promise<TokenSet> {
  return postToken(cfg, { client_id: cfg.clientId, grant_type: 'refresh_token', refresh_token: refreshToken }, fetchFn)
}

/**
 * GET autenticado na API. Respeita o 429 com Retry-After (a GGG revoga o acesso de quem insiste).
 * Não tenta de novo sozinho: devolve o erro com o tempo de espera para a interface mostrar.
 */
export async function apiGet<T>(cfg: OAuthConfig, token: TokenSet, path: string, fetchFn: FetchFn = fetch): Promise<T> {
  const res = await fetchFn(GGG_API_URL + path, {
    headers: { Authorization: `Bearer ${token.accessToken}`, 'User-Agent': userAgent(cfg) }
  })
  if (res.status === 429) {
    const ra = Number(res.headers.get('Retry-After') ?? '')
    throw new GggApiError('limite de pedidos da GGG atingido', 429, Number.isFinite(ra) ? ra : undefined)
  }
  if (!res.ok) throw new GggApiError(`a API da GGG respondeu HTTP ${res.status}`, res.status)
  return (await res.json()) as T
}

export interface CharacterListEntry {
  id: string
  name: string
  class: string
  league?: string
  level: number
}

/** GET /character/poe2 */
export async function listCharacters(cfg: OAuthConfig, token: TokenSet, fetchFn: FetchFn = fetch): Promise<CharacterListEntry[]> {
  const j = await apiGet<{ characters: CharacterListEntry[] }>(cfg, token, '/character/poe2', fetchFn)
  return j.characters
}

/** GET /character/poe2/<nome>. Devolve o texto JSON completo, que o PoB lê com loadBuildFromJSON. */
export async function getCharacterJson(cfg: OAuthConfig, token: TokenSet, name: string, fetchFn: FetchFn = fetch): Promise<string> {
  const j = await apiGet<{ character: unknown }>(cfg, token, `/character/poe2/${encodeURIComponent(name)}`, fetchFn)
  return JSON.stringify(j.character)
}
