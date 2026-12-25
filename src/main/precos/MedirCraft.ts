// Fase 17: quanto cada runa (ou cada mod de joia) rende na sua build. Roda num motor separado: o Ctrl+C não espera.
// A medida é a do ranking de atributos (fase 9): a peça que você usa hoje com a linha a mais, calculada pelo PoB. Ou seja, é o
// ganho de MAIS uma runa; não desconta a que já está no encaixe. As linhas "Bonded" (ascensão do Shaman) ficam fora.
import type { EngineProcess } from '../engine/EngineProcess'
import type { EngineCommands } from '@shared/engine'
import type { Craft, MedidaCraft } from '@shared/craft'
import type { AppSettings } from '@shared/ipc'
import { modRows, type ModCatalogMod, type ModRankProgress } from '@shared/modRank'
import { pesosDe, type Pesos } from '@shared/nota'

type Req = <K extends keyof EngineCommands>(cmd: K, params: EngineCommands[K]['params']) => Promise<EngineCommands[K]['result']>
const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])
/** "+(5-8) to Strength" -> "+8 to Strength": o topo da faixa, como no ranking de atributos */
export const topo = (l: string): string => l.replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, '$2')

/** a peça usada hoje que serve de lugar para medir: a mesma base primeiro, depois o mesmo tipo de equipamento (ou de joia) */
async function lugar(req: Req, c: Craft, base: string): Promise<{ slot: string; item: string }> {
  const b = c.base(base)
  if (!b) throw new Error('base fora dos dados: sem dado')
  const pecas = arr(b.j ? await req('joias_na_arvore', {}) : await req('equipped', {})).flatMap((s) => (s.item?.baseName ? [{ slot: s.slot, item: s.item.name ?? s.item.baseName, base: c.base(s.item.baseName) }] : []))
  const raio = (x: typeof b) => x.t.includes('radius_jewel')
  const mesmo = pecas.filter((p) => p.base && (b.j ? p.base.j && raio(p.base) === raio(b) : !!b.r && p.base.r?.join() === b.r.join()))
  const p = mesmo.find((x) => x.base!.n[0] === b.n[0]) ?? mesmo[0]
  if (!p) throw new Error(b.j ? `sem joia ${raio(b) ? 'de raio ' : ''}encaixada na sua árvore para medir` : 'a sua build não usa esse tipo de equipamento: sem onde medir')
  return p
}

export async function medir(req: Req, c: Craft, base: string, pesos: Pesos, o: { onProgress?: (p: ModRankProgress) => void; cancelled?: () => boolean; chunk?: number } = {}): Promise<MedidaCraft> {
  const t0 = Date.now()
  const { slot, item } = await lugar(req, c, base)
  const b = c.base(base)!
  // o mesmo efeito em runas diferentes é calculado uma vez só
  const porLinhas = new Map<string, { ids: string[]; linhas: string[] }>()
  const cands = b.j ? c.opcoes(base, 100).map((x) => ({ id: x.tiers[0]!.id, linhas: x.tiers[0]!.t.map(topo) })) : c.runasDa(b).map((x) => ({ id: x.r.id, linhas: x.t }))
  for (const x of cands) {
    if (!x.linhas.length) continue
    const k = x.linhas.join('\n')
    const g = porLinhas.get(k)
    if (g) g.ids.push(x.id)
    else porLinhas.set(k, { ids: [x.id], linhas: x.linhas })
  }
  const grupos = [...porLinhas.values()]
  const mods = grupos.map((g): ModCatalogMod => ({ id: g.ids[0]!, group: g.ids[0]!, type: 'Prefix', level: 1, lines: g.linhas, test: g.linhas }))
  const out: MedidaCraft = { base, slot, item, linhas: {}, ms: 0 }
  const chunk = o.chunk ?? 10
  let antes: Parameters<typeof modRows>[3] | undefined
  for (let i = 0; i < mods.length; i += chunk) {
    if (o.cancelled?.()) { out.parou = true; break }
    const parte = mods.slice(i, i + chunk)
    o.onProgress?.({ phase: `medindo em ${item}`, done: i, total: mods.length, etaSec: i ? Math.round(((Date.now() - t0) / i) * (mods.length - i) / 1000) : undefined })
    const g = await req('mod_gains', { slot, base: !antes, mods: parte.map((m) => ({ id: m.id, lines: m.test })) })
    antes ??= g.before ?? {}
    modRows(slot, parte, { ...g, mods: arr(g.mods) }, antes, pesos).forEach((r, k) => {
      for (const id of grupos[i + k]!.ids) out.linhas[id] = { nota: r.nota.valor, dps: r.dps, golpes: r.golpes, extras: r.extras, ...(r.unsupported.length || r.error ? { semDado: r.error ?? 'o PoB não calcula este efeito' } : {}) }
    })
  }
  out.ms = Date.now() - t0
  return out
}

export interface MedirDeps {
  motor: (xml: string, nome: string) => Promise<EngineProcess>
  principal: () => EngineProcess | undefined
  settings: () => AppSettings
  craft: () => Craft
  progresso: (p: ModRankProgress) => void
  log: (m: string) => void
}
export class MedirCraft {
  private rodando?: { parar: boolean }
  constructor(private readonly d: MedirDeps) {}
  cancelar(): void { if (this.rodando) this.rodando.parar = true }
  async medir(base: unknown): Promise<MedidaCraft> {
    if (typeof base !== 'string') throw new Error('base inválida')
    const e = this.d.principal()
    if (!e) throw new Error('importe a sua build primeiro')
    if (this.rodando) throw new Error('já está medindo')
    const run = (this.rodando = { parar: false })
    let w: EngineProcess | undefined
    try {
      this.d.progresso({ phase: 'ligando um motor separado', done: 0, total: 1 })
      w = await this.d.motor((await e.request('export_xml', {})).xml, 'sua build')
      const st = this.d.settings()
      const r = await medir(w.request.bind(w), this.d.craft(), base, pesosDe(st.notaObjetivo, st.notaPesoDano), { onProgress: this.d.progresso, cancelled: () => run.parar })
      this.d.log(`craft: medidas ${Object.keys(r.linhas).length} linha(s) em ${r.slot}, ${r.ms} ms${r.parou ? ' (parou antes)' : ''}`)
      return r
    } finally { this.rodando = undefined; w?.stop() }
  }
}
