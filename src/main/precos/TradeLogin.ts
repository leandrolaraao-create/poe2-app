// Login opcional no site do trade (Leandro 20/12/2026: "sim" ao login do Guia do Exilado, para a soma ponderada completa).
// Como o Guia do Exilado (MIT, main/src/trade/trade-auth.cjs): a pessoa entra no site oficial numa janela do app, numa
// sessão separada (partição própria). O app nunca vê a senha. O cookie POESESSID fica só nessa sessão, gravado em
// disco pelo próprio Chromium (no Windows, cifrado pelo DPAPI) e só vai para o site oficial do trade. "Sair" apaga tudo.
// Sem login, nada muda: a busca segue anônima.
import { BrowserWindow, session, shell, type Session } from 'electron'
import { SITE_TRADE } from '@shared/tradeLink'
import type { LoginTrade } from './TradeApi'

const PARTICAO = 'persist:ggg-trade'
/** endereços que podem abrir dentro da janela de login (o site e os logins da Steam, Microsoft/Xbox) */
const HOSTS_LOGIN = [
  /(^|\.)pathofexile2\.com$/i, /(^|\.)pathofexile\.com$/i, /(^|\.)steamcommunity\.com$/i, /(^|\.)steampowered\.com$/i,
  /^(login|account|signup)\.live\.com$/i, /^login\.microsoftonline\.com$/i, /^login\.microsoft\.com$/i,
  /^account\.microsoft\.com$/i, /(^|\.)xboxlive\.com$/i, /^account\.xbox\.com$/i
]
const HOST_TRADE = /(^|\.)pathofexile2\.com$/i
/** o cookie do site não tem validade: o Chromium apagaria ao fechar; o app guarda por 90 dias (renovado quando o site manda de novo) */
const GUARDAR_S = 90 * 24 * 60 * 60
/** um 401/403 isolado não derruba o login para sempre: tenta de novo depois de 5 min */
const TENTAR_DE_NOVO_MS = 5 * 60 * 1000

export const hostDeLogin = (url: string): boolean => {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && HOSTS_LOGIN.some((re) => re.test(u.hostname))
  } catch { return false }
}

export interface EstadoLogin { logado: boolean; expirou: boolean }

export class TradeLogin implements LoginTrade {
  private configurado = false
  private janela?: BrowserWindow
  private expiradoEm = 0

  constructor(private readonly log: (m: string) => void) {}

  private sessao(): Session {
    const ses = session.fromPartition(PARTICAO)
    if (!this.configurado) {
      this.configurado = true
      ses.setPermissionRequestHandler((_wc, _p, cb) => cb(false))
      // o Cloudflare marca o cookie como "Partitioned" e o fetch não tem chave de partição: tira a marca
      ses.webRequest.onHeadersReceived((d, next) => {
        const h = d.responseHeaders ?? {}
        for (const k of Object.keys(h)) if (k.toLowerCase() === 'set-cookie') h[k] = h[k]!.map((c) => c.split(';').filter((p) => p.trim().toLowerCase() !== 'partitioned').join(';'))
        next({ responseHeaders: h })
      })
      ses.cookies.on('changed', (_e, c, _cause, removido) => {
        if (removido || !c.session || c.name !== 'POESESSID' || !HOST_TRADE.test(c.domain ?? '')) return
        void ses.cookies.set({ url: SITE_TRADE, name: c.name, value: c.value, domain: c.domain, path: c.path, secure: c.secure, httpOnly: c.httpOnly, sameSite: c.sameSite, expirationDate: Math.floor(Date.now() / 1000) + GUARDAR_S })
          .then(() => ses.cookies.flushStore()).catch((err: Error) => this.log(`trade login: sessão não guardada (${err.message})`))
      })
    }
    return ses
  }

  private async temCookie(): Promise<boolean> {
    return (await this.sessao().cookies.get({ url: SITE_TRADE, name: 'POESESSID' })).length > 0
  }

  async estado(): Promise<EstadoLogin> {
    const expirou = this.expiradoEm > 0 && Date.now() - this.expiradoEm < TENTAR_DE_NOVO_MS
    return { logado: !expirou && (await this.temCookie()), expirou }
  }

  async fetchComLogin(): Promise<typeof fetch | undefined> {
    if (!(await this.estado()).logado) return undefined
    const ses = this.sessao()
    return ((url: string, init?: RequestInit) => ses.fetch(url, { ...init, credentials: 'include' })) as unknown as typeof fetch
  }

  expirou(): void {
    if (!this.expiradoEm) this.log('trade login: o site recusou a sessão guardada')
    this.expiradoEm = Date.now()
  }

  /** abre a página de login do site oficial; fecha sozinha quando o site mostra a conta */
  entrar(pai?: BrowserWindow): Promise<EstadoLogin> {
    if (this.janela && !this.janela.isDestroyed()) { this.janela.show(); this.janela.focus() }
    else {
      this.sessao()
      const w = new BrowserWindow({
        width: 980, height: 760, parent: pai, title: 'Entrar no site do trade (a senha vai só para a GGG)', autoHideMenuBar: true, backgroundColor: '#181613',
        // sem preload: o site não recebe nada do app
        webPreferences: { partition: PARTICAO, contextIsolation: true, nodeIntegration: false, sandbox: true }
      })
      this.janela = w
      w.removeMenu()
      w.webContents.setWindowOpenHandler(({ url }) => {
        if (hostDeLogin(url)) void w.loadURL(url)
        else if (/^https:/i.test(url)) void shell.openExternal(url)
        return { action: 'deny' }
      })
      w.webContents.on('will-navigate', (ev, url) => {
        if (hostDeLogin(url)) return
        ev.preventDefault()
        if (/^https:/i.test(url)) void shell.openExternal(url)
      })
      w.webContents.on('did-navigate', (_e, url) => {
        try {
          const u = new URL(url)
          if (HOST_TRADE.test(u.hostname) && /^\/my-account/i.test(u.pathname)) {
            this.expiradoEm = 0
            setTimeout(() => { if (!w.isDestroyed()) w.close() }, 800)
          }
        } catch { /* endereço inválido: ignora */ }
      })
      void w.loadURL(`${SITE_TRADE}/login`)
      this.log('trade login: janela aberta')
    }
    const w = this.janela!
    return new Promise((resolve) => w.once('closed', () => { this.janela = undefined; void this.estado().then(resolve) }))
  }

  async sair(): Promise<EstadoLogin> {
    if (this.janela && !this.janela.isDestroyed()) this.janela.close()
    const ses = this.sessao()
    await ses.clearStorageData()
    await ses.clearCache()
    this.expiradoEm = 0
    this.log('trade login: saiu')
    return this.estado()
  }
}
