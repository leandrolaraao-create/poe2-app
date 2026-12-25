// Fase 17: craft assistido no processo principal. Guarda o plano que o overlay acompanha, responde ao Ctrl+Alt+C com o próximo
// passo e consulta o trade pelo item pronto (um clique = uma consulta, a mesma regra 7i da fase 6c). Nunca age no jogo.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { Craft, filtrosPronto, lerItem, numEx, precoEmEx, proximoPasso, type AlvoCraft, type CraftDados, type PlanoCraft } from '@shared/craft'
import type { CambioTabela } from '@shared/cambio'
import type { SealPayload } from '@shared/ipc'
import type { TradeResultado } from '@shared/tradeLink'
import type { TradeApi } from './TradeApi'

export interface CraftDeps {
  dados: () => string
  statsTrade: () => string
  arquivo: () => string
  liga: () => string
  trade: () => Pick<TradeApi, 'consultar'>
  cambio: () => CambioTabela | undefined
  log: (m: string) => void
}

const alvoValido = (v: unknown): AlvoCraft => {
  const x = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  if (typeof x.base !== 'string' || typeof x.ilvl !== 'number' || !(x.ilvl >= 1 && x.ilvl <= 100) || !Array.isArray(x.mods) || x.mods.length > 6 || !x.mods.every((m) => typeof m === 'string')
    || (x.runas !== undefined && (!Array.isArray(x.runas) || x.runas.length > 6 || !x.runas.every((m) => typeof m === 'string')))) throw new Error('alvo do craft inválido')
  return { base: x.base, ilvl: Math.floor(x.ilvl), mods: x.mods as string[], ...((x.runas as string[] | undefined)?.length ? { runas: x.runas as string[] } : {}) }
}

export class CraftApp {
  private c?: Craft
  private atual?: PlanoCraft
  private lido = false
  private textos?: Map<string, string>
  constructor(private readonly d: CraftDeps) {}

  craft(): Craft { return (this.c ??= new Craft(JSON.parse(readFileSync(this.d.dados(), 'utf8')) as CraftDados)) }

  plano(): PlanoCraft | undefined {
    if (!this.lido) {
      this.lido = true
      try { if (existsSync(this.d.arquivo())) this.atual = this.validar(JSON.parse(readFileSync(this.d.arquivo(), 'utf8'))) } catch { /* plano de outra versão dos dados: começa sem */ }
    }
    return this.atual
  }
  private validar(v: unknown): PlanoCraft {
    const a = alvoValido(v)
    const x = v as Record<string, unknown>
    const p = this.craft().problemas(a)
    if (p.length) throw new Error(p[0])
    const garantida = typeof x.garantida === 'string' ? x.garantida : undefined
    if (garantida && !this.craft().essencia(garantida)) throw new Error('essência desconhecida')
    return { ...a, nivel: x.nivel === 1 || x.nivel === 2 ? x.nivel : 0, ...(garantida ? { garantida } : {}) }
  }
  /** undefined = parar de acompanhar */
  seguir(v: unknown): void {
    this.lido = true
    this.atual = v === undefined || v === null ? undefined : this.validar(v)
    if (this.atual) writeFileSync(this.d.arquivo(), JSON.stringify(this.atual))
    else rmSync(this.d.arquivo(), { force: true })
    this.d.log(this.atual ? `craft: acompanhando ${this.atual.base}` : 'craft: parou')
  }

  /** selo do próximo passo; undefined = sem plano ou o item é de outra base (segue a avaliação normal) */
  passo(texto: string): Omit<SealPayload, 'x' | 'y'> | undefined {
    const p = this.plano()
    if (!p) return undefined
    const it = lerItem(this.craft(), texto)
    if (!it || it.base?.n[0] !== p.base) return undefined
    const r = proximoPasso(this.craft(), p, it)
    const preco = precoEmEx(this.d.cambio())
    const valores = (r.usar ?? []).map(preco)
    const custo = !valores.length ? [] : valores.every((v): v is number => v !== undefined) ? [`custa ≈ ${numEx(valores.reduce((a, b) => a + b, 0))} ex`] : ['custo: sem dado']
    const op = r.opcional ? preco(r.opcional) : undefined
    if (r.opcional) custo.push(op !== undefined ? `com o presságio, mais ${numEx(op)} ex` : 'preço do presságio: sem dado')
    this.d.log(`craft: ${r.palavra}`)
    return { verdict: r.tom === 'agora' ? 'melhor' : r.tom === 'pior' ? 'pior' : 'sem-dado', title: `craft · ${p.base}`, palavra: r.palavra, tom: r.tom, lines: [...r.linhas, ...custo], ttlMs: 15000 }
  }

  async pronto(v: unknown): Promise<TradeResultado & { fora: string[] }> {
    const a = alvoValido(v)
    const p = this.craft().problemas(a)
    if (p.length) throw new Error(p[0])
    const liga = this.d.liga()
    if (!liga) throw new Error('escolha a liga na aba Preços')
    this.textos ??= new Map((JSON.parse(readFileSync(this.d.statsTrade(), 'utf8')) as { result: { entries: { id: string; text: string }[] }[] }).result.flatMap((g) => g.entries.map((e) => [e.id, e.text] as const)))
    const { filtros, fora } = filtrosPronto(this.craft(), a, this.textos)
    const r = await this.d.trade().consultar({ lang: 'en', liga, rarity: 'RARE', base: a.base, filtros })
    this.d.log(`craft: item pronto ${r.ok ? `${r.total ?? 0} à venda` : r.erro}`)
    return { ...r, fora }
  }
}
