// Varredura por mecânica (Leandro 18/12/2026): a partir das TAGs e mecânicas da skill X, todos os únicos com nível
// exigido até o da etapa e os nós da árvore que tocam qualquer uma delas, em 4 tipos, cada peça medida no PoB.
// A mecânica de cada linha vem das etiquetas que o próprio PoB pôs no efeito; linha que o PoB não entende é
// classificada pelo texto e fica "sem dado". Regra global, por mecânica (nunca skill por skill).

/** 1 = mais dano da mecânica; 2 = mais vezes ou mais forte; 3 = espalhar; 4 = ligar a mecânica onde não existia */
export type TipoVarredura = 1 | 2 | 3 | 4
export const TIPOS: TipoVarredura[] = [1, 2, 3, 4]
export const TIPO_PT: Record<TipoVarredura, string> = {
  1: 'Mais dano',
  2: 'Mais vezes ou mais forte',
  3: 'Espalhar',
  4: 'Liga a mecânica'
}
export const TIPO_EXPLICA: Record<TipoVarredura, string> = {
  1: 'dano, efeito ou penetração da mecânica, ou mais dano contra inimigo com o estado',
  2: 'chance, acúmulos, duração, mais projéteis ou área',
  3: 'passa o efeito para outros inimigos',
  4: 'a skill passa a ter a mecânica (ex.: passa a envenenar, ou parte do dano vira outro tipo)'
}
export const MECANICA_PT: Record<string, string> = {
  Poison: 'veneno', Bleed: 'sangramento', Ignite: 'ignição', Shock: 'choque', Chill: 'resfriamento', Freeze: 'congelamento',
  Electrocute: 'eletrocussão', Physical: 'físico', Fire: 'fogo', Cold: 'frio', Lightning: 'raio', Chaos: 'caos',
  Projectile: 'projétil', Area: 'área', Melee: 'corpo a corpo', Minion: 'lacaio', Totem: 'totem', Dot: 'dano ao longo do tempo'
}
export const mecanicaPt = (m: string): string => MECANICA_PT[m] ?? m

export interface AchadoVarredura { mec: string; tipo: TipoVarredura }
export interface LinhaVarredura {
  linha: string
  /** false = o PoB não entende a linha: classificada pelo texto, "sem dado" */
  lida: boolean
  achados: AchadoVarredura[] | Record<string, never>
}
interface PecaBase {
  nome: string
  tipos: TipoVarredura[] | Record<string, never>
  mecanicas: string[] | Record<string, never>
  /** alguma linha que toca a mecânica o PoB não lê */
  semDado: boolean
  linhas: LinhaVarredura[] | Record<string, never>
  /** variação % do dano da skill X (foco) e dos golpes aguentados, contra a build de agora */
  dano?: number
  defesa?: number
  nota?: number
  /** por que não foi medida */
  semMedida?: string
}
export interface UnicoVarredura extends PecaBase { tipoItem?: string; nivel: number; parte?: string }
export interface NoVarredura extends PecaBase { id: number; custo: number; tipoNo: 'chave' | 'notavel' | 'pequeno' | 'ascensao' }
export interface VarreduraResult {
  skill?: string
  nivel: number
  maxCusto: number
  /** mecânicas que a skill X tem hoje, pelo PoB */
  mecanicas: string[] | Record<string, never>
  unicos: UnicoVarredura[] | Record<string, never>
  nos: NoVarredura[] | Record<string, never>
  calculos: number
  limite?: boolean
}

const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])
export const lista = arr

/** peça "rende" quando a medida passa de 0,05% no dano ou na defesa */
export const rende = (p: PecaBase): boolean => (p.dano ?? 0) > 0.05 || (p.defesa ?? 0) > 0.05

/** ordem da tela: o que mais ajuda primeiro (nota medida), sem medida e "sem dado" no fim do seu tipo */
export function ordenar<T extends PecaBase>(l: T[]): T[] {
  const sc = (p: T): number => (typeof p.nota === 'number' ? p.nota : typeof p.dano === 'number' ? p.dano : -1e9)
  return [...l].sort((a, b) => sc(b) - sc(a) || a.nome.localeCompare(b.nome))
}

/** peças de um tipo (uma peça pode estar em mais de um tipo) */
export function porTipo<T extends PecaBase>(l: T[], tipo: TipoVarredura): T[] {
  return ordenar(l.filter((p) => arr(p.tipos).includes(tipo)))
}

/** o motivo, em português, de a peça estar na lista: as mecânicas e os tipos de cada linha */
export function motivo(p: PecaBase): string {
  const partes: string[] = []
  for (const l of arr(p.linhas)) {
    const ach = arr(l.achados).map((a) => `${TIPO_PT[a.tipo].toLowerCase()} (${mecanicaPt(a.mec)})`)
    partes.push(`"${l.linha}" → ${[...new Set(ach)].join(', ')}${l.lida ? '' : ' [o PoB não lê: sem dado]'}`)
  }
  return partes.join('; ')
}

/** texto da medida: "sem dado" quando o PoB não leu a linha que importa e a medida deu zero */
export function medidaTxt(v: number | undefined, p: PecaBase): string {
  if (p.semMedida) return p.semMedida
  if (v === undefined) return 'sem dado'
  if (Math.abs(v) < 0.05 && p.semDado) return 'sem dado'
  return `${v > 0 ? '+' : ''}${v.toFixed(1).replace('.', ',')}%`
}
