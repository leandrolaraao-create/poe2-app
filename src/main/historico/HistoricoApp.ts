// Fase 8: liga o histórico ao app. Uma falha aqui nunca derruba a importação: o app registra no log e avisa na aba.
import type { AppSettings, BuildSource, ImportResult } from '@shared/ipc'
import type { StatKey } from '@shared/engine'
import { compararFotos, diferencasContas, dpsDe, mesmasContas, type DiffFotos, type FotoContexto, type FotoPersonagem, type HistoricoLista, type Nomes } from '@shared/historico'
import { quebraEntre, type ImpactoMotor } from '@shared/patch'
import { EngineProcess, type EnginePaths } from '../engine/EngineProcess'
import { encodePobCode } from '../build/pobCode'
import { fotografar, Historico, personagemDe, type Chapa } from './Historico'

const NUMEROS: [string, StatKey][] = [
  ['Vida', 'Life'], ['Escudo de energia', 'EnergyShield'], ['Mana', 'Mana'], ['Vida efetiva', 'TotalEHP'], ['Golpes que você aguenta', 'TotalNumberOfHits'],
  ['Resistência a fogo', 'FireResist'], ['Resistência a gelo', 'ColdResist'], ['Resistência a raio', 'LightningResist'], ['Resistência a caos', 'ChaosResist']
]

export interface HistoricoDeps {
  arquivo: () => string
  paths: () => EnginePaths | undefined
  /** motor da build do app e de onde ela veio */
  principal: () => EngineProcess | undefined
  origem: () => BuildSource | undefined
  /** XML da última importação, como veio */
  importado: () => string | undefined
  referencia: () => { xml: string; nome: string } | undefined
  settings: () => AppSettings
  pob: () => string | undefined
  condicoes: (w: EngineProcess, st: AppSettings) => Promise<void>
  nomes: Nomes
  /** o histórico mudou: a aba relê */
  mudou: () => void
  progresso: (p: { feitas: number; total: number }) => void
  log: (m: string) => void
}

const ORIGEM: Record<BuildSource['kind'], string> = {
  'codigo-pob': 'código do PoB', 'api-ggg': 'API oficial', 'arquivo-pob': 'arquivo do PoB', 'arquivo-build': 'guia (.build)', montada: 'montada no app'
}

export class HistoricoApp {
  private db?: Historico
  private atual?: FotoPersonagem
  private erro?: string
  private medindo = false
  private motorPronto?: { k: string; r: ImpactoMotor }

  constructor(private readonly d: HistoricoDeps) {}

  private banco(): Historico { return (this.db ??= new Historico(this.d.arquivo())) }
  private ctx(): Omit<FotoContexto, 'alvo' | 'penalidade'> {
    const s = this.d.settings()
    return { pob: this.d.pob(), comoNoJogo: s.comoNoJogo, danoNoAlvo: s.danoNoAlvo, potencial: s.potencial, buildInteira: s.buildInteira, inimigoAndando: s.inimigoAndando, rajada: s.rajada, honesta: s.conditionsHonest, ligarSozinho: s.conditionsAuto }
  }

  /** depois de cada importação */
  async importou(r: ImportResult): Promise<void> {
    try {
      const xml = this.d.importado()
      const e = this.d.principal()
      if (!xml || !e) return
      const p = personagemDe(r.source, xml, r.summary)
      this.atual = p
      const c = await fotografar(e, this.ctx())
      // código vazio (sem itens, habilidades e árvore) não é um momento da build
      if (!c.conteudo.itens.length && !c.conteudo.grupos.length && !c.conteudo.nos.length) return
      const g = this.banco().guardar({ personagem: p.chave, tipo: 'importacao', origem: ORIGEM[r.source.kind], ...c, xml }, p.nome)
      this.erro = undefined
      this.d.log(g.nova ? `histórico: foto ${g.id} guardada` : 'histórico: nada mudou desde a última foto')
    } catch (err) {
      this.erro = `Não deu para guardar a foto da última importação: ${(err as Error).message}`
      this.d.log(`ERRO histórico: ${(err as Error).message}`)
    }
    this.d.mudou()
  }

  /** a pessoa pediu: a build que está no app agora, ou a build-alvo (a de agora ou a referência carregada) */
  async guardar(o: { tipo: 'manual' | 'alvo'; de: 'agora' | 'referencia'; personagem?: string }): Promise<number> {
    let c: Chapa
    let origem: string
    let p = this.atual
    if (o.de === 'referencia') {
      const ref = this.d.referencia()
      if (!ref) throw new Error('abra um guia ou uma build de referência primeiro (Seguir um guia)')
      c = await this.noMotor(async (w) => { await this.carregar(w, ref.xml); return fotografar(w, this.ctx()) })
      origem = ref.nome
    } else {
      const e = this.d.principal()
      const src = this.d.origem()
      if (!e || !src) throw new Error('carregue ou monte uma build primeiro')
      c = await fotografar(e, this.ctx())
      origem = ORIGEM[src.kind]
      p ??= personagemDe(src, c.xmlAgora, c.summary)
    }
    const db = this.banco()
    // o alvo vale para o personagem aberto na tela
    if (o.tipo === 'alvo' && o.personagem) p = db.lista().personagens.find((x) => x.chave === o.personagem) ?? p
    if (!p) throw new Error('importe o seu personagem primeiro: o alvo fica guardado no histórico dele')
    const g = db.guardar({ personagem: p.chave, tipo: o.tipo, origem, ...c, xml: c.xmlAgora }, p.nome)
    this.d.log(`histórico: ${o.tipo === 'alvo' ? 'build-alvo' : 'foto'} ${g.id} guardada a pedido`)
    this.d.mudou()
    return g.id
  }

  async lista(): Promise<HistoricoLista> {
    const db = this.banco()
    const e = this.d.origem() ? this.d.principal() : undefined
    const s = e ? await e.request('summary', {}) : undefined
    const st = this.d.settings()
    const contextoAgora: FotoContexto | undefined = this.d.pob()
      ? { ...this.ctx(), alvo: st.enemyType ?? s?.alvo?.tipo, penalidade: st.resistPenalty ?? s?.resistPenalty } : undefined
    return { ...db.lista(), atual: this.atual?.chave, contextoAgora, aviso: this.erro ?? db.aviso }
  }

  comparar(a: number, b: number): DiffFotos { return compararFotos(this.banco().conteudo(a), this.banco().conteudo(b), this.d.nomes) }
  codigo(id: number): string { return encodePobCode(this.banco().xml(id)) }
  anotar(id: number, nota: string): void { this.banco().anotar(id, nota); this.d.mudou() }
  apagar(id: number): void { this.banco().apagar(id); this.d.log(`histórico: foto ${id} apagada a pedido`); this.d.mudou() }
  voltarMedidas(chave: string): void { this.banco().voltarMedidas(chave); this.d.mudou() }

  /** Mede de novo todas as fotos do personagem com o motor e as escolhas de agora, para a linha comparar igual com igual. */
  async medirDeNovo(chave: string): Promise<{ feitas: number; falhas: number }> {
    if (this.medindo) throw new Error('já estou medindo')
    this.medindo = true
    try {
      const db = this.banco()
      const agora = (await this.lista()).contextoAgora
      // foto que já está com as contas de agora não precisa de outra medida
      const fotos = db.lista().fotos.filter((f) => f.personagem === chave && !(agora && mesmasContas(f.medida.contexto, agora)))
      let falhas = 0
      await this.noMotor(async (w) => {
        for (const [i, f] of fotos.entries()) {
          this.d.progresso({ feitas: i, total: fotos.length })
          try {
            await this.carregar(w, db.xml(f.id))
            db.remedir(f.id, (await fotografar(w, this.ctx())).medida)
          } catch (err) { falhas++; this.d.log(`ERRO histórico, foto ${f.id}: ${(err as Error).message}`) }
        }
      })
      this.d.progresso({ feitas: fotos.length, total: fotos.length })
      this.d.mudou()
      return { feitas: fotos.length - falhas, falhas }
    } finally { this.medindo = false }
  }

  /**
   * Fase 14: a mesma build, antes e depois de trocar a versão do motor. Usa a última foto medida com outra versão do PoB e
   * mede de novo com a de agora; os números do dia continuam guardados. undefined = nenhuma foto de outra versão.
   */
  async impactoMotor(): Promise<ImpactoMotor | undefined> {
    const pob = this.d.pob()
    if (!pob || !this.atual) return undefined
    const f = this.banco().ultimaDeOutroPob(this.atual.chave, pob)
    if (!f) return undefined
    const base = { de: f.medida.contexto.pob, para: pob, quando: f.criada }
    const quebra = quebraEntre(base.de!, pob)
    if (quebra) return { ...base, linhas: [], aviso: quebra }
    const k = JSON.stringify([f.id, pob, this.d.settings()])
    if (this.motorPronto?.k === k) return this.motorPronto.r
    const nova = await this.noMotor(async (w) => { await this.carregar(w, this.banco().xml(f.id)); return (await fotografar(w, this.ctx())).medida })
    const outras = diferencasContas(f.medida.contexto, nova.contexto).filter((x) => x !== 'versão do PoB')
    // com outra diferença nas contas não dá para dizer que foi o motor: melhor nenhum número
    const r: ImpactoMotor = outras.length ? { ...base, linhas: [], aviso: `além da versão do PoB, mudou: ${outras.join(', ')}. Volte essas escolhas para como estavam no dia da foto e tente de novo` } : {
      ...base,
      linhas: [
        ...f.medida.habilidades.map((h) => ({ nome: `Dano por segundo: ${this.d.nomes.gema(h.nome)}`, antes: h.dps, depois: dpsDe(nova, h.nome) })),
        ...NUMEROS.map(([nome, s]) => ({ nome, antes: f.medida.stats[s], depois: nova.stats[s] }))
      ].filter((l) => l.antes !== undefined || l.depois !== undefined)
    }
    this.motorPronto = { k, r }
    return r
  }

  /** motor separado: a build do app não muda */
  private async noMotor<T>(fn: (w: EngineProcess) => Promise<T>): Promise<T> {
    const paths = this.d.paths()
    if (!paths) throw new Error('motor não está pronto')
    const w = new EngineProcess(paths)
    try { await w.start(); return await fn(w) } finally { w.stop() }
  }

  /** a build no motor separado, com o mesmo alvo, penalidade e Configuração do app */
  private async carregar(w: EngineProcess, xml: string): Promise<void> {
    const st = this.d.settings()
    await w.request('load_xml', { xml, name: 'histórico' })
    if (st.resistPenalty !== null) await w.request('set_config', { name: 'resistancePenalty', value: st.resistPenalty })
    if (st.enemyType !== null) await w.request('set_config', { name: 'enemyIsBoss', value: st.enemyType })
    await this.d.condicoes(w, st)
  }

  fechar(): void { try { this.db?.fechar() } catch { /* já fechado */ } this.db = undefined }
}
