// Fase 14: liga o alerta de patch ao app. A lista de mudanças vem pronta no instalador (src/shared/data/patches); aqui ela é
// cruzada com a build carregada. O app não lê os arquivos do jogo.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import condicoes from '@shared/data/condicoes.json'
import { PATCHES } from '@shared/data/patches'
import type { Nomes } from '@shared/historico'
import { cruzarPatch, motorTemPatch, type Grafo, type ImpactoPatch, type PatchDados, type PatchVisao } from '@shared/patch'
import type { EngineProcess } from '../engine/EngineProcess'
import { lerConteudo } from '../historico/Historico'

export interface PatchDeps {
  /** arquivo que guarda qual patch a pessoa já viu */
  arquivo: () => string
  principal: () => EngineProcess | undefined
  pob: () => string | undefined
  nomes: Nomes
  log: (m: string) => void
  /** só para teste */
  patches?: PatchDados[]
}

export class PatchApp {
  constructor(private readonly d: PatchDeps) {}
  private get patches(): PatchDados[] { return this.d.patches ?? PATCHES }

  private visto(): string {
    try { return existsSync(this.d.arquivo()) ? String((JSON.parse(readFileSync(this.d.arquivo(), 'utf8')) as { visto?: string }).visto ?? '') : '' } catch { return '' }
  }
  marcarVisto(): void {
    const f = this.d.arquivo()
    mkdirSync(dirname(f), { recursive: true })
    writeFileSync(f, JSON.stringify({ visto: this.patches.at(-1)?.para.jogo ?? '' }))
  }

  /** o impacto de cada patch na build de agora, do mais novo para o mais velho */
  async ver(): Promise<PatchVisao> {
    const e = this.d.principal()
    if (!e) throw new Error('carregue o seu personagem primeiro')
    const c = await lerConteudo(e)
    const patches = [...this.patches].reverse().map((p) => this.traduzir(cruzarPatch(p, c, condicoes as unknown as Grafo)))
    const novo = patches[0]
    if (novo) this.d.log(`patch ${novo.para.jogo}: ${novo.impactos.filter((i) => i.fonte === 'jogo').length} mudança(s) do jogo na build`)
    const motor = this.d.pob()
    return { patches, motor, motorEmDia: this.patches.length ? motorTemPatch(motor, this.patches.at(-1)!) : undefined, visto: this.visto() }
  }

  private traduzir(p: ImpactoPatch): ImpactoPatch {
    const { gema, no, linha } = this.d.nomes
    return {
      ...p,
      impactos: p.impactos.map((i) => ({
        ...i,
        peca: i.lugar === 'habilidade' || i.lugar === 'suporte' ? gema(i.peca) : i.no ? no({ id: i.no, nome: i.peca, tipo: '', stats: [] }) : i.peca,
        ...(i.lugar === 'no' || i.lugar === 'item' ? { menos: i.menos.map((l) => (/^[^:]+: [\d,]+$/.test(l) ? l : linha(l))), mais: i.mais.map((l) => (/^[^:]+: [\d,]+$|não nasce mais$/.test(l) ? l : linha(l))) } : {})
      }))
    }
  }
}
