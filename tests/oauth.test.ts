import { describe, expect, it } from 'vitest'
import { buildAuthorizeUrl, createPkce, exchangeCode, getCharacterJson, GggApiError, pkceChallenge, userAgent, type OAuthConfig } from '../src/main/ggg/oauth'

const cfg: OAuthConfig = { clientId: 'meuapp', redirectUri: 'http://127.0.0.1:8080/callback', appVersion: '0.1.0', contact: 'contato@exemplo' }

describe('login da GGG (sem rede)', () => {
  it('PKCE S256 bate com o vetor do RFC 7636', () => {
    expect(pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
    const p = createPkce()
    expect(p.verifier.length).toBeGreaterThanOrEqual(43)
    expect(pkceChallenge(p.verifier)).toBe(p.challenge)
  })
  it('monta a URL de login com os parâmetros da doc', () => {
    const u = new URL(buildAuthorizeUrl(cfg, { verifier: 'v', challenge: 'c' }, 's'))
    expect(u.origin + u.pathname).toBe('https://www.pathofexile.com/oauth/authorize')
    expect(Object.fromEntries(u.searchParams)).toEqual({
      client_id: 'meuapp', response_type: 'code', scope: 'account:characters', state: 's',
      redirect_uri: 'http://127.0.0.1:8080/callback', code_challenge: 'c', code_challenge_method: 'S256'
    })
  })
  it('User-Agent no formato pedido pela GGG', () => {
    expect(userAgent(cfg)).toBe('OAuth meuapp/0.1.0 (contact: contato@exemplo)')
  })
  it('troca o código pelo token', async () => {
    let sent: { url: string; body: string; ua: string } | undefined
    const fake = (async (url: string, init: RequestInit) => {
      sent = { url, body: String(init.body), ua: (init.headers as Record<string, string>)['User-Agent']! }
      return new Response(JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_in: 36000, scope: 'account:characters' }))
    }) as unknown as typeof fetch
    const t = await exchangeCode(cfg, 'cod', 'ver', fake)
    expect(sent!.url).toBe('https://www.pathofexile.com/oauth/token')
    expect(new URLSearchParams(sent!.body).get('code_verifier')).toBe('ver')
    expect(new URLSearchParams(sent!.body).get('grant_type')).toBe('authorization_code')
    expect(sent!.ua).toMatch(/^OAuth meuapp\//)
    expect(t.accessToken).toBe('a')
  })
  it('429 vira erro com o Retry-After, sem tentar de novo', async () => {
    let calls = 0
    const fake = (async () => { calls++; return new Response('', { status: 429, headers: { 'Retry-After': '60' } }) }) as unknown as typeof fetch
    const err = await getCharacterJson(cfg, { accessToken: 'a', expiresAt: 0, scope: '' }, 'Fulano', fake).catch((e) => e)
    expect(err).toBeInstanceOf(GggApiError)
    expect(err.retryAfterSeconds).toBe(60)
    expect(calls).toBe(1)
  })
  it('pede o personagem no realm poe2 e devolve só o objeto character', async () => {
    let url = ''
    const fake = (async (u: string) => { url = u; return new Response(JSON.stringify({ character: { name: 'Fulano Ç' } })) }) as unknown as typeof fetch
    const j = await getCharacterJson(cfg, { accessToken: 'a', expiresAt: 0, scope: '' }, 'Fulano Ç', fake)
    expect(url).toBe('https://api.pathofexile.com/character/poe2/Fulano%20%C3%87')
    expect(JSON.parse(j)).toEqual({ name: 'Fulano Ç' })
  })
})
