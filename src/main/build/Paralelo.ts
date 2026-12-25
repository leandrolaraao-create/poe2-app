// 0.1.80 (Leandro 17/12/2026): seguir o guia com melhorias em paralelo. Três builds lado a lado: a da pessoa (motor
// principal), a etapa do guia que cabe no nível dela e a melhor variação (o guia com as trocas que superam sem piorar
// as metas). A procura roda num motor separado, em segundo plano, quando a pessoa segue o guia, importa o personagem
// ou sobe de nível. O Ctrl+C usa um motor a mais (um só, que alterna entre o guia e a variação) para as duas notas.
import { EngineProcess, type EnginePaths } from '../engine/EngineProcess'
import type { AppSettings } from '@shared/ipc'
import type { EquippedSlot, PlannerConv, SkillList } from '@shared/engine'
import type { GemGroups, RefProfile, TreeState } from '@shared/montar'
import { danoPorSkill, metasDaRef, PCT_REF_PADRAO } from '@shared/refProfile'
import { pesosDe } from '@shared/nota'
import { describeBreak, evaluate } from '@shared/evaluate'
import {
  colunaDe, diferencasGuia, juntarProximos, porqueDiscordam, runPassosGuia, runVariacao,
  type NotaParalelo, type ParaleloEstado, type ParaleloItem, type Track
} from '@shared/paralelo'

/** de onde vem o guia: as etapas do .build (o app escolhe a do nível) ou um XML pronto (código do PoB) */
export type FonteGuia =
  | { tipo: 'etapas'; nome: string; etapas: { nome: string; dados: Record<string, unknown> }[]; escolhida: number; nivel?: number }
  | { tipo: 'xml'; nome: string; xml: string }

export interface ParaleloDeps {
  paths: () => EnginePaths | undefined
  /** motor da build da pessoa (só leitura) */
  principal: () => EngineProcess | undefined
  /** há build da pessoa no app e ela é o personagem (não a própria build do guia) */
  temPersonagem: () => boolean
  settings: () => AppSettings
  /** caixas da Configuração (mesma regra do app) num motor separado */
  condicoes: (w: EngineProcess, st: AppSettings) => Promise<void>
  enviar: (e: ParaleloEstado) => void
  /** o guia seguido mudou (undefined = parou): fica guardado para a próxima abertura do app */
  guardar: (g?: { fonte: FonteGuia; skill?: string }) => void
  log: (m: string) => void
  slotPt: (s: string) => string
  noPt: (id: number, en?: string) => string
  gemaPt: (en: string) => string
}

const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])
const MAX_TROCAS = 6

export class Paralelo {
  estado: ParaleloEstado = { fase: 'parado', temPersonagem: false, melhorias: [], motivos: [], passosGuia: [], proximos: [] }
  private fonte?: FonteGuia
  private guiaXml?: string
  private varXml?: string
  private tracks: Track[] = []
  /** habilidade comparada nas três colunas, escolhida pela pessoa; vazio = a principal da lateral */
  private skillEscolhida?: string
  /** contador de rodadas: uma nova cancela a anterior */
  private rodada = 0
  private nivelUsado?: number
  private espera?: NodeJS.Timeout
  /** motor do Ctrl+C e o que está carregado nele */
  private cmp?: EngineProcess
  private cmpTem?: 'guia' | 'variacao'
  private cmpFila: Promise<unknown> = Promise.resolve()

  constructor(private readonly d: ParaleloDeps) {}

  get ativo(): boolean { return !!this.fonte }

  /** fase 11: a etapa do guia que está sendo seguida (a do nível da pessoa), para os pesos e o "no alvo" */
  guiaAtual(): { xml: string; nome: string } | undefined {
    return this.fonte && this.guiaXml ? { xml: this.guiaXml, nome: this.estado.guia?.etapa ?? this.fonte.nome } : undefined
  }

  /** app aberto de novo: volta a seguir o guia de antes, com a habilidade que a pessoa tinha escolhido */
  retomar(g: { fonte: FonteGuia; skill?: string }): void {
    if (this.fonte) return // a pessoa já seguiu outro
    this.skillEscolhida = g.skill
    this.seguir(g.fonte)
  }

  /** começa a seguir um guia (troca o anterior) */
  seguir(fonte: FonteGuia): void {
    this.fonte = fonte
    this.d.guardar({ fonte, skill: this.skillEscolhida })
    this.nivelUsado = undefined
    this.guiaXml = this.varXml = undefined
    this.cmpTem = undefined
    void this.rodar(true)
  }

  parar(): void {
    this.fonte = undefined
    this.d.guardar()
    this.rodada++
    this.guiaXml = this.varXml = undefined
    this.estado = { fase: 'parado', temPersonagem: this.d.temPersonagem(), melhorias: [], motivos: [], passosGuia: [], proximos: [] }
    this.cmp?.stop()
    this.cmp = undefined
    this.cmpTem = undefined
    this.d.enviar(this.estado)
  }

  /** troca a habilidade comparada (vazio = volta a seguir a principal da lateral) e refaz a procura */
  escolherSkill(nome?: string): void {
    this.skillEscolhida = nome || undefined
    this.publicar({ skillEscolhida: this.skillEscolhida })
    this.cmpTem = undefined
    if (!this.fonte) return
    this.d.guardar({ fonte: this.fonte, skill: this.skillEscolhida })
    void this.rodar(false)
  }

  /** a build da pessoa mudou (importou, atualizou, equipou): refaz a procura um pouco depois (junta mudanças seguidas) */
  mudou(): void {
    if (!this.fonte) return
    if (this.espera) clearTimeout(this.espera)
    this.espera = setTimeout(() => { this.espera = undefined; void this.rodar(false) }, 1500)
  }

  private publicar(p: Partial<ParaleloEstado>): void {
    this.estado = { ...this.estado, ...p }
    this.d.enviar(this.estado)
  }

  private async preparar(w: EngineProcess, xml: string): Promise<void> {
    const st = this.d.settings()
    await w.request('load_xml', { xml, name: 'guia' })
    await w.request('set_focus', { key: st.notaFoco })
    await w.request('set_defense', { modo: st.notaDefesa })
    if (st.enemyType !== null) await w.request('set_config', { name: 'enemyIsBoss', value: st.enemyType })
    await this.d.condicoes(w, st)
  }

  /** nível do personagem (sem personagem: o do guia) */
  private async nivelPessoa(): Promise<number | undefined> {
    if (!this.d.temPersonagem()) return undefined
    const e = this.d.principal()
    if (!e) return undefined
    try { return (await e.request('summary', {})).level } catch { return undefined }
  }

  /** a etapa do guia que cabe no nível: a última cuja árvore cabe nos pontos do nível (conta do PoB) */
  private async montarGuia(w: EngineProcess, nivel: number | undefined): Promise<{ xml: string; etapa: string; nivel: number; auto: boolean; avisos: string[] }> {
    const f = this.fonte!
    if (f.tipo === 'xml') return { xml: f.xml, etapa: f.nome, nivel: nivel ?? 0, auto: false, avisos: ['Guia por código do PoB: o app usa a etapa escolhida na tela.'] }
    if (nivel === undefined) {
      const et = f.etapas[f.escolhida] ?? f.etapas[0]!
      const c: PlannerConv = await w.request('from_planner', { ...et.dados, level: f.nivel })
      return { xml: c.xml, etapa: et.nome, nivel: c.nivel, auto: false, avisos: arr(c.avisos) }
    }
    let ultima: { c: PlannerConv; nome: string } | undefined
    for (let i = f.etapas.length - 1; i >= 0; i--) {
      const et = f.etapas[i]!
      const c: PlannerConv = await w.request('from_planner', { ...et.dados, level: nivel })
      ultima = { c, nome: et.nome }
      if (c.pontos.used <= c.pontos.levelMax) return { xml: c.xml, etapa: et.nome, nivel, auto: true, avisos: arr(c.avisos) }
    }
    // nenhuma cabe: a primeira etapa, no nível do personagem, com o aviso do PoB
    return { xml: ultima!.c.xml, etapa: ultima!.nome, nivel, auto: true, avisos: ['Nenhuma etapa do guia cabe nos pontos do seu nível; o app usa a primeira.', ...arr(ultima!.c.avisos)] }
  }

  private async rodar(novo: boolean): Promise<void> {
    const paths = this.d.paths()
    if (!this.fonte || !paths) return
    const minha = ++this.rodada
    const vale = () => minha === this.rodada && !!this.fonte
    const t0 = Date.now()
    const temPersonagem = this.d.temPersonagem()
    const w = new EngineProcess(paths, 600000)
    try {
      await w.start()
      // 1) a etapa do guia no nível do personagem (só quando o nível muda)
      const nivel = await this.nivelPessoa()
      if (novo || !this.guiaXml || nivel !== this.nivelUsado) {
        this.publicar({ fase: 'montando o guia', erro: undefined, temPersonagem, nivelPersonagem: nivel })
        const g = await this.montarGuia(w, nivel)
        if (!vale()) return
        this.guiaXml = g.xml
        this.nivelUsado = nivel
        this.cmpTem = undefined
        this.publicar({ guia: { nome: this.fonte.nome, etapa: g.etapa, nivel: g.nivel, etapaAuto: g.auto, avisos: g.avisos } })
      }
      await this.preparar(w, this.guiaXml!)
      const prof = (await w.request('ref_profile', {})) as RefProfile
      const sk = (await w.request('skills', {})) as SkillList
      const st = this.d.settings()
      const pesos = pesosDe(st.notaObjetivo, st.notaPesoDano)
      const gEq = await w.request('equipped', {})
      const gArv = await w.request('tree_state', {})
      const gGem = await w.request('gem_groups', {})
      const nomesNos = new Map(gArv.nodes.map((n) => [n.id, n.name]))

      // a build da pessoa (só leitura no motor principal)
      const e = this.d.principal()
      let voce: ReturnType<typeof colunaDe>
      let euEq: EquippedSlot[] = []
      let eu: { xml: string; arv: TreeState; gem: GemGroups; mesmaClasse: boolean; skills: SkillList } | undefined
      let suaPrincipal: string | undefined
      if (temPersonagem && e) {
        const pe = (await e.request('ref_profile', {})) as RefProfile
        const s = pe.summary
        suaPrincipal = s.mainSkill?.name
        voce = colunaDe(s, danoPorSkill(pe))
        euEq = await e.request('equipped', {})
        eu = { xml: (await e.request('export_xml', {})).xml, arv: await e.request('tree_state', {}), gem: await e.request('gem_groups', {}), mesmaClasse: s.className === prof.summary.className, skills: pe.skills ?? (await e.request('skills', {})) }
      }

      // REGRA GLOBAL (Leandro 17/12): a mesma habilidade nas três colunas. Padrão = a principal escolhida na lateral;
      // a pessoa pode trocar. A variação é procurada pelo dano dessa habilidade no guia (se o guia a tiver).
      const mg = sk.groups.find((x) => x.index === sk.mainGroup)
      const principalGuia = mg?.actives.find((a) => a.index === (mg.mainActive ?? 1))?.name
      const skill = this.skillEscolhida ?? suaPrincipal ?? principalGuia
      let tg: Track | undefined
      for (const gr of sk.groups) {
        if (gr.enabled === false) continue
        for (const a of gr.actives) if (skill && a.name === skill && !tg) tg = { group: gr.index, active: a.index }
      }
      if (!tg && mg) tg = { group: mg.index, active: mg.mainActive ?? 1 }
      this.tracks = tg ? [tg] : []
      const noGuia = !!skill && danoPorSkill(prof).has(skill)
      const { metas } = metasDaRef(prof, noGuia ? skill : principalGuia, PCT_REF_PADRAO)
      const avisoSkill = skill && !noGuia ? `O guia não usa ${this.d.gemaPt(skill)}: a melhor variação foi procurada pelo dano de ${principalGuia ? this.d.gemaPt(principalGuia) : 'a principal do guia'}.` : undefined
      const lista = new Set<string>()
      for (const k of Object.keys(voce?.danos ?? {})) lista.add(k)
      for (const k of danoPorSkill(prof).keys()) lista.add(k)
      this.publicar({ skill, skillEscolhida: this.skillEscolhida, skills: [...lista].sort(), avisoSkill })
      this.publicar({ fase: 'procurando melhorias', metas, colunas: { voce, guia: colunaDe(prof.summary, danoPorSkill(prof)) } })

      // 2) a variação: o guia com as trocas que superam
      const meus = euEq.filter((x) => x.raw).map((x) => ({ slot: x.slot, raw: x.raw!, name: x.item?.name ?? x.slot }))
      const v = await runVariacao(w.request.bind(w) as never, {
        tracks: this.tracks, pesos, metas, meusItens: meus, maxTrocas: MAX_TROCAS, suportes: true,
        nomeSlot: this.d.slotPt, nomeNo: (id, en) => this.d.noPt(id, en || nomesNos.get(id)), nomeGema: this.d.gemaPt
      }, (f) => { if (vale()) this.publicar({ motivos: [f] }) }, () => !vale())
      if (!vale()) return
      this.varXml = v.melhorias.length ? v.xml : undefined
      this.cmpTem = undefined
      const varProf = v.melhorias.length ? ((await w.request('ref_profile', {})) as RefProfile) : undefined

      // 3) passos do guia medidos na build da pessoa (o que falta para chegar no guia)
      let passos: ParaleloEstado['passosGuia'] = []
      if (eu) {
        this.publicar({ fase: 'medindo os passos do guia', melhorias: v.melhorias, motivos: v.motivos })
        const dif = diferencasGuia({ eq: gEq, arvore: gArv, gemas: gGem }, { eq: euEq, arvore: eu.arv, gemas: eu.gem }, eu.mesmaClasse)
        await this.preparar(w, eu.xml)
        let etr: Track[] = eu.skills.mainGroup ? [{ group: eu.skills.mainGroup, active: eu.skills.groups.find((x) => x.index === eu!.skills.mainGroup)?.mainActive ?? 1 }] : []
        for (const gr of eu.skills.groups) for (const a of gr.actives) if (skill && a.name === skill) etr = [{ group: gr.index, active: a.index }]
        passos = await runPassosGuia(w.request.bind(w) as never, { tracks: etr, pesos, metas, dif, slotPt: this.d.slotPt, gemaPt: this.d.gemaPt }, () => !vale())
        if (!vale()) return
        if (!eu.mesmaClasse) v.motivos.push('Árvore do guia: a sua classe é outra, então a árvore do guia não entra nos passos.')
      }
      const ms = Date.now() - t0
      this.publicar({
        fase: 'pronto', melhorias: v.melhorias, motivos: v.motivos, passosGuia: passos, proximos: juntarProximos(passos, v.melhorias),
        colunas: { ...this.estado.colunas, variacao: varProf ? colunaDe(varProf.summary, danoPorSkill(varProf)) : this.estado.colunas?.guia }, em: new Date().toISOString(), ms
      })
      this.d.log(`guia em paralelo: etapa ${this.estado.guia?.etapa} no nível ${this.estado.guia?.nivel}, ${v.melhorias.length} melhoria(s), ${passos.length} passo(s) do guia em ${ms} ms`)
    } catch (err) {
      if (vale()) {
        this.publicar({ fase: 'erro', erro: ((err as Error).message.split('\n')[0] ?? '').replace(/^.*?\.lua:\d+: /, '') })
        this.d.log(`ERRO guia em paralelo: ${(err as Error).message}`)
      }
    } finally { w.stop() }
  }

  /** Ctrl+C: o item contra o guia e contra a variação (motor do Ctrl+C, um pedido de cada vez) */
  avaliarItem(raw: string): Promise<ParaleloItem | undefined> {
    const job = this.cmpFila.then(() => this.avaliarAgora(raw), () => this.avaliarAgora(raw))
    this.cmpFila = job.catch(() => undefined)
    return job
  }

  private async avaliarAgora(raw: string): Promise<ParaleloItem | undefined> {
    const paths = this.d.paths()
    if (!this.fonte || !this.guiaXml || !paths) return undefined
    if (!this.cmp) {
      this.cmp = new EngineProcess(paths)
      await this.cmp.start()
      this.cmpTem = undefined
    }
    const st = this.d.settings()
    const pesos = pesosDe(st.notaObjetivo, st.notaPesoDano)
    const nota = async (qual: 'guia' | 'variacao'): Promise<NotaParalelo | undefined> => {
      const xml = qual === 'guia' ? this.guiaXml : this.varXml
      if (!xml) return undefined
      if (this.cmpTem !== qual) { await this.preparar(this.cmp!, xml); this.cmpTem = qual }
      const r = await this.cmp!.request('compare', { raw, track: [] })
      if (!r.slots.length) return undefined
      const ev = evaluate(r, pesos)
      const best = [...ev.slots].sort((a, b) => (b.nota?.valor ?? -Infinity) - (a.nota?.valor ?? -Infinity))[0]!
      return { slot: best.slot, nota: best.nota?.valor, dano: best.nota?.dano, defesa: best.nota?.defesa, quebra: best.breaks[0] && describeBreak(best.breaks[0]) }
    }
    try {
      const igual = !this.varXml
      // carregar a build é a parte cara: começa pela que já está no motor (uma carga por item em vez de duas)
      let guia: NotaParalelo | undefined, variacao: NotaParalelo | undefined
      if (!igual && this.cmpTem === 'variacao') { variacao = await nota('variacao'); guia = await nota('guia') }
      else { guia = await nota('guia'); variacao = igual ? guia : await nota('variacao') }
      return { guia, variacao, variacaoIgual: igual, porque: igual ? undefined : porqueDiscordam(guia, variacao, this.estado.melhorias) }
    } catch (err) {
      this.d.log(`guia em paralelo: Ctrl+C sem nota (${(err as Error).message})`)
      this.cmp?.stop()
      this.cmp = undefined
      return undefined
    }
  }

  /** a chave do jogo mudou: o motor do Ctrl+C nasce de novo com ela */
  reiniciarCmp(): void {
    this.cmp?.stop()
    this.cmp = undefined
    this.cmpTem = undefined
  }

  fechar(): void {
    this.rodada++
    this.cmp?.stop()
    this.cmp = undefined
  }
}
