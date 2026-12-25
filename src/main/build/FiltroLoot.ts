// Fase 13: gera o filtro de loot da build importada ou da referência (etapa do guia). Roda num motor separado, como o
// ranking de atributos: o Ctrl+C não espera. A conta e o texto do arquivo ficam em src/shared/filtroLoot.ts.
import type { EngineProcess } from '../engine/EngineProcess'
import type { AppSettings } from '@shared/ipc'
import type { ModRankProgress, ModRankSlot } from '@shared/modRank'
import { gerarFiltro, pecasDoFiltro, type FiltroDados, type FiltroOpcoes, type FiltroResultado } from '@shared/filtroLoot'
import { pesosDe } from '@shared/nota'
import { rankMods } from './ModRanker'

export interface FiltroPedido extends FiltroOpcoes {
  de: 'minha' | 'referencia'
  /** mede os mods no PoB (demora); falso = só bases, classes e raridade */
  mods: boolean
}
export type FiltroGerado = FiltroResultado & { nome: string; nivel?: number; ms: number }

export interface FiltroDeps {
  /** motor novo com a build carregada e as configurações do app (o da fase 11) */
  motor: (xml: string, nome: string) => Promise<EngineProcess>
  principal: () => EngineProcess | undefined
  referencia: () => { xml: string; nome: string } | undefined
  settings: () => AppSettings
  dados: () => FiltroDados
  progresso: (p: ModRankProgress) => void
  log: (m: string) => void
}

export class FiltroLoot {
  private ocupado = false
  private parar = false
  constructor(private readonly d: FiltroDeps) {}

  cancelar(): void { this.parar = true }

  async gerar(o: FiltroPedido): Promise<FiltroGerado> {
    if (this.ocupado) throw new Error('já está gerando um filtro')
    this.ocupado = true
    this.parar = false
    const t0 = Date.now()
    let w: EngineProcess | undefined
    try {
      let xml: string
      let nome: string
      if (o.de === 'referencia') {
        const r = this.d.referencia()
        if (!r) throw new Error('abra o guia ou a build de referência primeiro')
        ;({ xml, nome } = r)
      } else {
        const e = this.d.principal()
        if (!e) throw new Error('importe a sua build primeiro')
        xml = (await e.request('export_xml', {})).xml
        nome = 'sua build'
      }
      w = await this.d.motor(xml, nome)
      const nivel = (await w.request('summary', {})).level
      const equipado = await w.request('equipped', { troca: true })
      let rank: ModRankSlot[] | undefined
      if (o.mods) {
        const st = this.d.settings()
        const r = await rankMods(w.request.bind(w), { pesos: pesosDe(st.notaObjetivo, st.notaPesoDano), onProgress: this.d.progresso, cancelled: () => this.parar })
        if (r.cancelled) throw new Error('cancelado')
        rank = r.slots
      }
      const dados = this.d.dados()
      const { pecas, avisos } = pecasDoFiltro(Array.isArray(equipado) ? equipado : [], rank, dados)
      if (!pecas.length) throw new Error('a build não tem nenhum item: sem dado para o filtro')
      const r = gerarFiltro({ nome, nivel }, pecas, o, dados)
      const ms = Date.now() - t0
      this.d.log(`filtro de loot (${o.de}): ${pecas.length} peça(s), ${r.blocos} bloco(s) em ${ms} ms`)
      return { ...r, avisos: [...avisos, ...r.avisos], nome, nivel, ms }
    } finally {
      this.ocupado = false
      w?.stop()
    }
  }
}
