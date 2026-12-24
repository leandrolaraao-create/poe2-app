// Fase 11 (Leandro 20/12/2026): comprar e analisar itens pela build de referência. Ver src/shared/compraAlvo.ts.
// Dois motores separados (o do Ctrl+C não para): um com a referência (pesos e "no alvo"), outro com a sua build
// ("agora"). O motor da referência fica aberto para o Ctrl+C dar a nota no alvo sem recarregar a build a cada tecla.
import { EngineProcess, type EnginePaths } from '../engine/EngineProcess'
import type { AppSettings } from '@shared/ipc'
import { numCurto, type CambioTabela } from '@shared/cambio'
import { describeBreak, evaluate, notaEntre } from '@shared/evaluate'
import { baseLimpa, dadosDaBase, foraDeBase, julgarBase, LIMIAR_BASE, type ModAlvo, type RespostaBase } from '@shared/bolsa'
import { pesosDe } from '@shared/nota'
import { PAGINA_TRADE } from '@shared/tradeLink'
import {
  consultaPorPeso, ganhoPorDivine, itemDoAnuncio, notasDaLista, pesosDosMods, precoEmDivine,
  type CompraProgresso, type CompraResultado, type LinhaCompra
} from '@shared/compraAlvo'
import type { TradeApi } from './TradeApi'

export interface CompraDeps {
  paths: () => EnginePaths | undefined
  /** motor da build da pessoa (só leitura: export_xml, equipped, summary) */
  principal: () => EngineProcess | undefined
  /** a build de referência: a etapa do guia em paralelo, senão a referência carregada; ausente = sem referência */
  referencia: () => { xml: string; nome: string } | undefined
  settings: () => AppSettings
  condicoes: (w: EngineProcess, st: AppSettings) => Promise<void>
  trade: () => TradeApi
  cambio: () => CambioTabela | undefined
  liga: () => string
  progresso: (p: CompraProgresso) => void
  log: (m: string) => void
}

export interface OpcoesCompra {
  slot: string
  /** filtra o nível exigido pelo nível do personagem */
  nivelDoPersonagem: boolean
  /** filtra Força/Destreza/Inteligência exigidas pelos atributos do personagem (opção, desligada por padrão) */
  atributosDoPersonagem?: boolean
  /** só únicos (Leandro 20/12) */
  unicos?: boolean
  /** máximo de anúncios (1 a 100) */
  max: number
}

const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])

export class CompraAlvo {
  private ocupado = false
  /** motor da referência para o Ctrl+C e o xml que está nele */
  private alvo?: EngineProcess
  private alvoXml?: string
  private fila: Promise<unknown> = Promise.resolve()
  /** fase 7: mods medidos por base e lugar na referência (o mesmo tipo de base não é medido duas vezes) */
  private basesMedidas = new Map<string, ModAlvo[]>()

  constructor(private readonly d: CompraDeps) {}

  private async preparar(w: EngineProcess, xml: string, nome: string): Promise<void> {
    const st = this.d.settings()
    await w.request('load_xml', { xml, name: nome })
    await w.request('set_focus', { key: st.notaFoco })
    await w.request('set_defense', { modo: st.notaDefesa })
    if (st.enemyType !== null) await w.request('set_config', { name: 'enemyIsBoss', value: st.enemyType })
    await this.d.condicoes(w, st)
  }

  /** motor novo com a build carregada e as configurações do app (o filtro de loot também usa) */
  async motor(xml: string, nome: string): Promise<EngineProcess> {
    const paths = this.d.paths()
    if (!paths) throw new Error('motor não está pronto')
    const w = new EngineProcess(paths, 600000)
    await w.start()
    try { await this.preparar(w, xml, nome) } catch (err) { w.stop(); throw err }
    return w
  }

  /** Busca no trade pelos pesos da referência e calcula cada anúncio no alvo e na sua build. Uma busca por clique. */
  async buscar(o: OpcoesCompra): Promise<CompraResultado> {
    if (this.ocupado) throw new Error('já está buscando')
    const principal = this.d.principal()
    if (!principal) throw new Error('importe a sua build primeiro')
    const liga = this.d.liga()
    if (!liga) throw new Error('escolha a liga na aba Preços (ou ligue o câmbio oficial para o app achar a liga)')
    this.ocupado = true
    const t0 = Date.now()
    const st = this.d.settings()
    const pesos = pesosDe(st.notaObjetivo, st.notaPesoDano)
    const avisos: string[] = []
    let wAlvo: EngineProcess | undefined
    let wAgora: EngineProcess | undefined
    try {
      this.d.progresso({ etapa: 'lendo a sua build' })
      const minhaXml = (await principal.request('export_xml', {})).xml
      const equipado = (await principal.request('equipped', {})).find((x) => x.slot === o.slot)
      const resumo = await principal.request('summary', {})
      const nivel = resumo.level
      const stt = (resumo.stats ?? {}) as Record<string, number | undefined>
      const atributosMax = o.atributosDoPersonagem ? { str: stt.Str, dex: stt.Dex, int: stt.Int } : undefined
      if (o.atributosDoPersonagem) avisos.push(`Atributo exigido até o que você tem hoje (Força ${stt.Str ?? 'sem dado'}, Destreza ${stt.Dex ?? 'sem dado'}, Inteligência ${stt.Int ?? 'sem dado'}), contando a peça que você usa nesse lugar: se ela dá atributo, trocá-la pode deixar faltar.`)
      const ref = this.d.referencia()
      const semReferencia = !ref
      if (semReferencia) avisos.push('Sem build de referência carregada: os pesos e o "no alvo" saem da sua build (carregue o guia ou o código do criador na aba Referência).')
      this.d.progresso({ etapa: 'pesos dos mods na referência (o PoB testa cada mod num item vazio)' })
      wAlvo = await this.motor(ref?.xml ?? minhaXml, ref?.nome ?? 'sua build')
      const pm = await wAlvo.request('peso_mods', { slot: o.slot, raw: equipado?.raw ?? undefined })
      const pd = pesosDosMods(pm, pesos)
      if (!pd.mods.length) throw new Error('nenhum mod rende nesse lugar na build de referência: sem busca')
      if (pd.somaAtual === undefined || pd.somaAtual <= 0) avisos.push('A peça de hoje não soma nada pelos pesos: a busca vai sem soma mínima.')
      const q = consultaPorPeso(pd, { liga, fracaoMinima: 0.5, nivelMax: o.nivelDoPersonagem ? nivel : undefined, atributosMax, unicos: o.unicos })
      this.d.progresso({ etapa: 'buscando no trade' })
      const r = await this.d.trade().buscarPorPeso(liga, { comLogin: q.comLogin, semLogin: q.semLogin }, Math.max(1, Math.min(100, Math.floor(o.max) || 100)), true, (feito: number, total: number) => this.d.progresso({ etapa: 'baixando os anúncios', feito, total }))
      if (r.sessaoExpirou) avisos.push('O site recusou o seu login guardado (sessão expirada): a busca foi sem login. Entre de novo na aba Preços.')
      if (!r.ok) throw new Error(r.erro ?? 'o trade não respondeu')
      const contagem = r.tipo === 'count'
      if (contagem) avisos.push(`Sem login o site não aceita a soma ponderada: a busca foi "pelo menos ${r.minimoFinal ?? 3} destes ${q.filtrosContagem} mods", sem soma mínima. A ordem abaixo continua a do PoB. Com o login no trade (aba Preços), a busca usa a soma completa.`)
      else if (r.autenticado) avisos.push(`Com o seu login: soma ponderada com ${q.filtros} mods${r.minimoFinal !== undefined ? `, soma mínima final ${numCurto(r.minimoFinal)}` : ''}${(r.buscas ?? 1) > 1 ? ` (${(r.buscas ?? 1) - 1} ajuste(s) do mínimo para chegar perto de ${Math.min(100, o.max)} anúncios)` : ''}.`)
      if (r.parcial) avisos.push(`Parou em ${r.parcial.pegos} de ${r.parcial.ids} anúncios: ${r.parcial.motivo}. Clique de novo depois.`)
      const lang = st.gameTerms === 'en' ? 'en' : 'pt'
      const url = r.id ? `${PAGINA_TRADE[lang]}/search/poe2/${encodeURIComponent(liga)}/${r.id}` : undefined
      const itens = r.anuncios.map((a) => ({ a, raw: itemDoAnuncio(a) }))
      const raws = itens.map((x) => x.raw ?? '')
      this.d.progresso({ etapa: 'calculando cada anúncio no alvo', feito: 0, total: raws.length })
      const ca = await wAlvo.request('compare_lista', { slot: o.slot, raws })
      const notasAlvo = notasDaLista({ before: ca.before, itens: arr(ca.itens) }, pesos)
      let notasAgora = notasAlvo
      if (!semReferencia) {
        this.d.progresso({ etapa: 'calculando cada anúncio na sua build', feito: 0, total: raws.length })
        wAgora = await this.motor(minhaXml, 'sua build')
        const c = await wAgora.request('compare_lista', { slot: o.slot, raws })
        notasAgora = notasDaLista({ before: c.before, itens: arr(c.itens) }, pesos)
      }
      const tabela = this.d.cambio()
      const linhas: LinhaCompra[] = itens.map(({ a, raw }, i) => {
        const p = a.listing?.price
        const divine = precoEmDivine(p?.amount, p?.currency, tabela)
        const alvo = notasAlvo[i]?.nota
        return {
          id: a.id, raw: raw ?? '', nome: [a.item?.name, a.item?.typeLine].filter(Boolean).join(', ') || 'item',
          valor: p?.amount, moeda: p?.currency, divine, conta: a.listing?.account?.name, publicado: a.listing?.indexed,
          alvo, agora: notasAgora[i]?.nota, porDivine: ganhoPorDivine(alvo, divine),
          naoLidas: notasAlvo[i]?.naoLidas ?? [], erro: raw ? notasAlvo[i]?.erro : 'anúncio sem dado do item'
        }
      })
      if (!tabela) avisos.push('Sem o câmbio oficial: preço em divine só para quem pediu em divine (ligue o câmbio na aba Preços).')
      const ms = Date.now() - t0
      this.d.log(`compra pela referência: ${o.slot}, ${pd.mods.length} mods com peso, ${linhas.length} anúncio(s) de ${r.total ?? '?'} em ${ms} ms`)
      return { slot: o.slot, alvoNome: ref?.nome ?? 'sua build', semReferencia, pesos: pd, minimo: contagem ? undefined : r.minimoFinal ?? q.minimo, filtros: contagem ? q.filtrosContagem : q.filtros, contagem, autenticado: r.autenticado, unicos: o.unicos, total: r.total, url, linhas, avisos, ms }
    } finally {
      this.ocupado = false
      wAlvo?.stop()
      wAgora?.stop()
    }
  }

  /**
   * Ctrl+C: a nota do item na build de referência (melhor lugar), com a mesma conta do Ctrl+C na sua build.
   * Sem referência: nada (o Ctrl+C já é a sua build).
   */
  notaNoAlvo(raw: string): Promise<{ nome: string; slot?: string; nota?: number; dano?: number; defesa?: number; quebra?: string } | undefined> {
    return this.naFila(() => this.notaAgora(raw))
  }

  private naFila<T>(fn: () => Promise<T>): Promise<T> {
    const job = this.fila.then(fn, fn)
    this.fila = job.catch(() => undefined)
    return job
  }

  /** o motor da referência com a build carregada (nasce na primeira vez e quando a referência muda) */
  private async motorAlvo(ref: { xml: string; nome: string }): Promise<EngineProcess> {
    if (!this.alvo || this.alvoXml !== ref.xml) {
      this.fechar()
      this.alvo = await this.motor(ref.xml, ref.nome)
      this.alvoXml = ref.xml
    }
    return this.alvo
  }

  /**
   * Fase 7: o item normal ou mágico serve de base para craft? Medido na build de referência (sem ela, na sua build):
   * a base limpa contra a base limpa que a build usa ali, e os mods que mais rendem nessa base (src/shared/bolsa.ts).
   */
  baseBoa(raw: string): Promise<RespostaBase> {
    return this.naFila(() => this.baseAgora(raw))
  }

  private async baseAgora(raw: string): Promise<RespostaBase> {
    const d = dadosDaBase(raw)
    const fora = foraDeBase(d)
    if (fora || !d) return { estado: 'ok', boa: false, motivo: fora ?? '' }
    try {
      const principal = this.d.principal()
      const ref = this.d.referencia() ?? (principal ? { xml: (await principal.request('export_xml', {})).xml, nome: 'sua build' } : undefined)
      if (!ref) return { estado: 'sem-dado', motivo: 'importe a sua build primeiro' }
      const w = await this.motorAlvo(ref)
      const st = this.d.settings()
      const pesos = pesosDe(st.notaObjetivo, st.notaPesoDano)
      const limpa = baseLimpa(d.base, d.implicitos)
      const cabe = await w.request('compare', { raw: limpa, track: [] })
      const equipados = await w.request('equipped', {})
      let melhor: RespostaBase | undefined
      let porque = 'não vai em nenhum lugar da build'
      for (const { slot } of cabe.slots) {
        // frasco e patuá têm outra lista de mods no jogo, que o mod_catalog não lê
        if (/^(?:Flask|Charm) /.test(slot)) { porque = 'frasco e patuá não entram na regra de base'; continue }
        const eq = equipados.find((x) => x.slot === slot)
        const lido = eq?.raw ? dadosDaBase(eq.raw) : undefined
        // peça mágica: o texto do PoB traz o nome inteiro; o nome da base vem do próprio PoB
        const dr = lido && { ...lido, base: eq?.item?.baseName ?? lido.base }
        if (!dr) { porque = `${ref.nome} não usa peça nesse lugar`; continue }
        if (dr.raridade === 'UNIQUE') { porque = `${ref.nome} usa um único nesse lugar`; continue }
        const nivel = Math.max((await w.request('summary', {})).level ?? 1, (await principal?.request('summary', {}))?.level ?? 1)
        const c = await w.request('compare_lista', { slot, raws: [baseLimpa(dr.base, dr.implicitos), limpa] })
        const [a, b] = arr(c.itens)
        const difBase = a?.after && b?.after ? notaEntre(a.after, b.after, pesos).valor : undefined
        const mods = await this.modsDaBase(w, ref, slot, d.base, limpa, nivel, difBase)
        const r = julgarBase({ base: d.base, nivelItem: d.nivelItem, baseRef: dr.base, refNome: ref.nome, difBase, mods, teto: nivel })
        if (r.estado === 'ok' && r.boa) return r
        melhor ??= r
      }
      return melhor ?? { estado: 'ok', boa: false, motivo: porque }
    } catch (err) {
      this.d.log(`base para craft: sem dado (${(err as Error).message})`)
      this.fechar()
      return { estado: 'sem-dado', motivo: 'o motor não respondeu' }
    }
  }

  /** ganho de cada mod (melhor tier até o nível) sozinho na base limpa; base que já perdeu não é medida */
  private async modsDaBase(w: EngineProcess, ref: { xml: string; nome: string }, slot: string, base: string, limpa: string, nivel: number, difBase: number | undefined): Promise<ModAlvo[]> {
    if (difBase === undefined || difBase < -LIMIAR_BASE) return []
    const st = this.d.settings()
    const pesos = pesosDe(st.notaObjetivo, st.notaPesoDano)
    const chave = JSON.stringify([slot, base, nivel, pesos])
    const ja = this.basesMedidas.get(chave)
    if (ja) return ja
    // a lista de mods do PoB sai da peça equipada: a base entra no lugar só para ler a lista, e a build volta como era
    await w.request('equip', { slot, raw: limpa })
    const cat = arr((await w.request('mod_catalog', { level: nivel })).slots).find((s) => s.slot === slot)
    await this.preparar(w, ref.xml, ref.nome)
    const lista = arr(cat?.mods).map((m) => ({ ...m, test: arr(m.test) }))
    const c = await w.request('compare_lista', { slot, raws: [limpa, ...lista.map((m) => `${limpa}\n${m.test.join('\n')}`)] })
    const [vazio, ...com] = arr(c.itens)
    const out: ModAlvo[] = []
    lista.forEach((m, i) => {
      const x = com[i]
      if (!vazio?.after || !x?.after || arr(x.unsupported).length) return
      const ganho = notaEntre(vazio.after, x.after, pesos).valor
      if (typeof ganho === 'number') out.push({ linha: m.test.join(' / '), tipo: m.type, nivel: m.level, ganho })
    })
    this.basesMedidas.set(chave, out)
    return out
  }

  private async notaAgora(raw: string): Promise<{ nome: string; slot?: string; nota?: number; dano?: number; defesa?: number; quebra?: string } | undefined> {
    const ref = this.d.referencia()
    if (!ref) { this.fechar(); return undefined }
    try {
      const alvo = await this.motorAlvo(ref)
      const st = this.d.settings()
      const r = await alvo.request('compare', { raw, track: [] })
      if (!r.slots.length) return { nome: ref.nome }
      const ev = evaluate(r, pesosDe(st.notaObjetivo, st.notaPesoDano))
      const best = [...ev.slots].sort((a, b) => (b.nota?.valor ?? -Infinity) - (a.nota?.valor ?? -Infinity))[0]!
      return { nome: ref.nome, slot: best.slot, nota: best.nota?.valor, dano: best.nota?.dano, defesa: best.nota?.defesa, quebra: best.breaks[0] && describeBreak(best.breaks[0]) }
    } catch (err) {
      this.d.log(`nota no alvo: sem dado (${(err as Error).message})`)
      this.fechar()
      return undefined
    }
  }

  /** a referência ou a Configuração mudou: o motor do Ctrl+C nasce de novo */
  fechar(): void {
    this.alvo?.stop()
    this.alvo = undefined
    this.alvoXml = undefined
    this.basesMedidas.clear()
  }
}
