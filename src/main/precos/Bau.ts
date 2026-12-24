// Fase 18a: estado da vista do baú no overlay (aba escolhida, ajuste de posição). Não lê a tela: só a posição do mouse
// quando a pessoa aperta a tecla durante o ajuste. O app não sabe que aba está aberta; quem diz é a pessoa, na barra.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { ajusteServe, calcularAjuste, casasDa, casasDoAjuste, casasNaTela, type BauAba, type BauAjuste, type BauCasa, type BauLayout, type BauPayload, type Ponto } from '@shared/bau'
import { textoHora, type CambioTabela } from '@shared/cambio'

export interface BauDeps {
  layout: BauLayout
  /** arquivo local com o ajuste e a última aba (fica fora das Configurações para o Salvar delas não apagar) */
  arquivo: string
  /** tamanho da janela do overlay e posição do mouse dentro dela, na mesma unidade */
  janela(): { larg: number; alt: number }
  mouse(): Ponto
  /** tabela do câmbio (undefined = sem dado), já atualizada se der */
  tabela(): Promise<{ tab?: CambioTabela; erro?: string }>
  tecla(): string
  pt(): boolean
  enviar(p: BauPayload): void
  log(m: string): void
}

interface Guardado { aba?: string; sub?: string; ajustes?: Record<string, BauAjuste>; ultimo?: string }

export class Bau {
  private visivel = false
  private aba: BauAba
  private sub?: string
  private ajustes: Record<string, BauAjuste> = {}
  /** aba do último ajuste feito: vale para as que ainda não têm um próprio */
  private ultimo?: string
  private passo?: { par: [BauCasa, BauCasa]; primeiro?: Ponto }
  private aviso?: string
  private cambio: { tab?: CambioTabela; erro?: string } = {}

  constructor(private readonly d: BauDeps) {
    let g: Guardado = {}
    try { if (existsSync(d.arquivo)) g = JSON.parse(readFileSync(d.arquivo, 'utf8')) as Guardado } catch { /* arquivo estragado: ajusta de novo */ }
    this.aba = d.layout.abas.find((a) => a.id === g.aba) ?? d.layout.abas[0]!
    this.sub = this.subValida(g.sub)
    for (const [id, a] of Object.entries(g.ajustes ?? {})) {
      if (a && [a.ox, a.oy, a.k, a.larg, a.alt].every(Number.isFinite) && a.k > 0) this.ajustes[id] = a
    }
    this.ultimo = g.ultimo
  }

  private subValida(s?: string): string | undefined { return this.aba.subs?.find((x) => x.id === s)?.id ?? this.aba.subs?.[0]?.id }

  private guardar(): void {
    try { writeFileSync(this.d.arquivo, JSON.stringify({ aba: this.aba.id, sub: this.sub, ajustes: this.ajustes, ultimo: this.ultimo } satisfies Guardado)) } catch (err) { this.d.log(`baú: não deu para guardar o ajuste (${(err as Error).message})`) }
  }

  private ajuste(): { a: BauAjuste; de?: BauAba } | undefined {
    const j = this.d.janela()
    const proprio = this.ajustes[this.aba.id]
    if (ajusteServe(proprio, j)) return { a: proprio }
    const outro = this.ultimo ? this.ajustes[this.ultimo] : undefined
    return ajusteServe(outro, j) ? { a: outro, de: this.d.layout.abas.find((x) => x.id === this.ultimo) } : undefined
  }

  /** A tecla do baú: no ajuste marca o ponto; fora dele, mostra ou esconde. */
  async tecla(): Promise<void> {
    if (this.visivel && this.passo) return this.marcar()
    if (this.visivel) return this.fechar()
    this.visivel = true
    this.aviso = undefined
    if (!this.ajuste()) this.comecarAjuste()
    this.enviar()
    this.cambio = await this.d.tabela()
    if (this.visivel) this.enviar()
  }

  fechar(): void { this.visivel = false; this.passo = undefined; this.aviso = undefined; this.enviar() }

  escolher(aba: string, sub?: string): void {
    const a = this.d.layout.abas.find((x) => x.id === aba)
    if (!a || !this.visivel) return
    this.aba = a
    this.sub = this.subValida(sub)
    this.aviso = undefined
    if (this.passo || !this.ajuste()) this.comecarAjuste()
    this.guardar()
    this.enviar()
  }

  ajustar(): void { if (this.visivel) { this.aviso = undefined; this.comecarAjuste(); this.enviar() } }

  /** outra tela do app mudou o tamanho da janela, o idioma... */
  enviar(): void { this.d.enviar(this.payload()) }

  private comecarAjuste(): void {
    const par = casasDoAjuste(casasDa(this.aba, this.sub))
    this.passo = par ? { par } : undefined
  }

  private marcar(): void {
    const p = this.passo!
    const m = this.d.mouse()
    if (!p.primeiro) { p.primeiro = m; this.aviso = undefined; return this.enviar() }
    const r = calcularAjuste(p.par[0], p.primeiro, p.par[1], m, this.d.janela())
    if ('erro' in r) { this.aviso = r.erro; this.comecarAjuste(); return this.enviar() }
    this.ajustes[this.aba.id] = r
    this.ultimo = this.aba.id
    this.passo = undefined
    this.aviso = undefined
    this.guardar()
    this.d.log(`baú: posição ajustada na aba ${this.aba.id} (escala ${r.k.toFixed(4)}, janela ${r.larg}x${r.alt})`)
    this.enviar()
  }

  payload(): BauPayload {
    const pt = this.d.pt()
    const nome = (x: { en: string; pt: string | null }): string => (pt && x.pt) || x.en
    const aj = this.passo ? undefined : this.ajuste()
    const { tab, erro } = this.cambio
    const alvo = this.passo?.par[this.passo.primeiro ? 1 : 0]
    return {
      visivel: this.visivel,
      abas: this.d.layout.abas.map((a) => ({ id: a.id, nome: nome(a) })),
      aba: this.aba.id,
      subs: (this.aba.subs ?? []).map((s) => ({ id: s.id, nome: nome(s) })),
      sub: this.sub,
      casas: this.visivel && aj ? casasNaTela(casasDa(this.aba, this.sub), aj.a, tab, pt) : [],
      ajuste: alvo ? { passo: this.passo!.primeiro ? 2 : 1, casa: nome(alvo), tecla: this.d.tecla(), onde: this.onde(alvo) } : undefined,
      aviso: this.aviso ?? (aj?.de ? `posição medida na aba ${nome(aj.de)}; se ficar torta aqui, use "Ajustar posição"` : undefined),
      rodape: tab ? `preço de 1 unidade · câmbio oficial · ${tab.liga} · ${textoHora(tab.horaIni)}${erro ? ` · sem atualizar: ${erro}` : ''} · — = sem dado` : erro ?? 'buscando o câmbio oficial…'
    }
  }

  /** "canto de cima, à esquerda": ajuda a achar a casa sem conhecer o nome do item */
  private onde(c: BauCasa): string {
    const casas = casasDa(this.aba, this.sub)
    const xs = casas.map((k) => k.x + k.l / 2), ys = casas.map((k) => k.y + k.a / 2)
    const terco = (v: number, l: number[], n: [string, string, string]): string => {
      const f = (v - Math.min(...l)) / (Math.max(...l) - Math.min(...l) || 1)
      return f < 1 / 3 ? n[0] : f > 2 / 3 ? n[2] : n[1]
    }
    return `${terco(c.y + c.a / 2, ys, ['em cima', 'no meio', 'embaixo'])}, ${terco(c.x + c.l / 2, xs, ['à esquerda', 'no centro', 'à direita'])}`
  }
}
