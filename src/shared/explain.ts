// "Por que esse número?" (fase 2): a resposta do motor pronta para a tela.
// Tudo vem do PoB; aqui só se traduz o rótulo (glossário do app) e se agrupa. Rótulo sem tradução fica "(en)".
import type { ExplainStat, Explanation } from './engine'
import { gemPt } from './gemNames'
import { nodePt } from './nodeNames'
import { SLOT_PT } from './sealFormat'
import { DD_EXPLAIN_LABEL } from './danoDefesa'
import { danoPartesView, type DanoParteView } from './danoAlvo'

export const EXPLAIN_LABEL = {
  ...DD_EXPLAIN_LABEL,
  CombinedDPS: 'Dano por segundo', Life: 'Vida', EnergyShield: 'Escudo de energia', Mana: 'Mana', Spirit: 'Espírito',
  ManaRegenRecovery: 'Regeneração de mana por segundo', FireResist: 'Resistência a fogo', ColdResist: 'Resistência a frio',
  LightningResist: 'Resistência a raio', ChaosResist: 'Resistência a caos'
} as Record<ExplainStat, string>

/** nomes dos mods do PoB (escolha do app, glossário) */
const MOD_PT: Record<string, string> = {
  Damage: 'dano', PhysicalDamage: 'dano físico', FireDamage: 'dano de fogo', ColdDamage: 'dano de frio', LightningDamage: 'dano de raio',
  ChaosDamage: 'dano de caos', ElementalDamage: 'dano elemental', Speed: 'velocidade (ataque ou conjuração)', CritChance: 'chance de crítico',
  CritMultiplier: 'bônus de dano crítico', Life: 'vida', EnergyShield: 'escudo de energia', Mana: 'mana', Spirit: 'espírito',
  ManaRegen: 'regeneração de mana', ManaRecoveryRate: 'recuperação de mana', FireResist: 'resistência a fogo', ColdResist: 'resistência a frio',
  LightningResist: 'resistência a raio', ChaosResist: 'resistência a caos', ElementalResist: 'resistências elementais',
  // fase 3
  Accuracy: 'precisão', Armour: 'armadura', Evasion: 'evasão', ArmourAndEvasion: 'armadura e evasão', Defences: 'defesas',
  BlockChance: 'chance de bloqueio', SpellBlockChance: 'chance de bloquear feitiço', DeflectionRating: 'índice de deflexão',
  EvasionGainAsDeflection: 'evasão ganha como deflexão', ArmourGainAsDeflection: 'armadura ganha como deflexão',
  LifeRegen: 'regeneração de vida', LifeRegenPercent: 'regeneração de vida (% da vida)', LifeRecoveryRate: 'recuperação de vida',
  EnergyShieldRegen: 'regeneração de escudo', EnergyShieldRegenPercent: 'regeneração de escudo (% do escudo)',
  EnergyShieldRecoveryRate: 'recuperação de escudo', EnergyShieldRecharge: 'recarga do escudo', StunThreshold: 'limite de atordoamento',
  MovementSpeed: 'velocidade de movimento'
}

/** rótulos entre parênteses da conta do PoB (aba Calcs) */
const CONTA_PT: Record<string, string> = {
  base: 'base', 'increased/reduced': 'aumentado/reduzido', 'more/less': 'mais/menos', 'average hit': 'acerto médio',
  'cast rate': 'usos por segundo', 'attack rate': 'ataques por segundo', 'converted from': 'convertido para outro', 'converted to': 'convertido deste',
  total: 'total', 'per second': 'por segundo', 'total mana regen': 'regeneração total de mana', degen: 'perda por segundo', recovery: 'recuperação',
  'overflow recovery': 'recuperação excedente', 'hits per second': 'acertos por segundo', 'hit rate': 'acertos por segundo',
  // fase 3 (aba Dano e defesa)
  'average damage': 'dano médio', 'damage from non-crits': 'dano dos acertos não críticos', 'damage from crits': 'dano dos acertos críticos',
  'crit chance': 'chance de crítico', 'base from Life': 'base pela vida', 'base from Tree': 'base pela árvore',
  'movement speed modifier': 'modificador de velocidade de movimento', 'effective movement speed modifier': 'modificador efetivo de velocidade de movimento',
  'total average number of hits you can take': 'média de golpes que você aguenta', 'total incoming damage': 'dano total recebido'
}
const CONTA_PREFIX_PT: Record<string, string> = { Min: 'Mínimo', Max: 'Máximo (limite)', Total: 'Total' }

const nf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
/** número do PoB (ponto decimal) no formato pt-BR */
const ptNum = (t: string) => t.replace(/-?\d+(?:\.\d+)?/g, (m) => nf.format(Number(m)).replace('-', '−'))

export function contaLinePt(line: string): string {
  // texto do PoB fora do rótulo entre parênteses (ex.: "Enemy level: 82 (…)"): fica como veio, marcado (en)
  const lab = /\(([^)]+)\)\s*$/.exec(line)
  const resto = (lab ? line.slice(0, lab.index) : line).replace(/^(Min|Max|Total):/, '')
  if (/[A-Za-z]{2,}/.test(resto)) return `${ptNum(line)} (en)`
  let l = line.replace(/\(([^)]+)\)\s*$/, (_m, lab: string) => `(${CONTA_PT[lab.trim()] ?? lab.trim() + ' (en)'})`)
  l = l.replace(/^(Min|Max|Total):/, (_m, k: string) => `${CONTA_PREFIX_PT[k] ?? k}:`)
  l = l.replace(/^x /, '× ')
  return ptNum(l)
}

const ATTR_PT: Record<string, string> = { Strength: 'Força', Dexterity: 'Destreza', Intelligence: 'Inteligência' }

export function origemPt(f: { origem: string; no?: number; nome?: string; regra?: string }): string {
  // E3: linha posta por uma regra do app (stat do jogo que o PoB não lê), com a fonte
  if (f.regra) return `Regra do app: ${f.regra}`
  const o = f.origem
  if (o === 'Base') return 'base do personagem (PoB)'
  if (ATTR_PT[o]) return `${ATTR_PT[o]} (atributo)`
  let m = /^Item:(-?\d+):(.+)$/.exec(o)
  if (m) return m[1]!.startsWith('-') ? `Item avaliado: ${m[2]}` : `Item: ${m[2]}`
  if (/^Tree:/.test(o)) return `Árvore: ${nodePt(f.no ?? '', f.nome) ?? (f.nome ? f.nome + ' (en)' : o)}`
  if (/^Skill:/.test(o)) return `Gema: ${gemPt(f.nome) ?? (f.nome ? f.nome + ' (en)' : o)}`
  m = /^Quest:(.+)$/.exec(o)
  if (m) return `Missão: ${m[1]} (en)`
  m = /^Many Sources:(.+)$/.exec(o)
  if (m) return `Várias fontes: ${m[1]} (en)`
  return `${o} (en)`
}

export interface ExplainView {
  stat: ExplainStat
  titulo: string
  valor?: number
  pobVersion?: string
  skill?: string
  conta: string[]
  partes: { nome: string; valor: number; op: string }[]
  grupos: { titulo: string; tipo: 'BASE' | 'INC' | 'MORE'; /** só soma onde o PoB soma (base e aumentado de um número só) */ total?: number; linhas: { de: string; mod: string; valor: number }[] }[]
  config: { rotulo: string; valor: string }[]
  missoes: { rotulo: string; valor: string }[]
  naoEntendidas: { onde: string; linha: string }[]
  /** 0.1.85: dano no alvo, parte por parte */
  danoPartes: DanoParteView[]
  valorPoB?: number
}

const PARTE_PT: Record<string, string> = {
  TotalDPS: 'dano por segundo dos acertos', TotalDotDPS: 'dano contínuo (inflamar, sangramento, veneno...) por segundo',
  ImpaleDPS: 'empalamento por segundo', CullMultiplier: 'golpe aniquilador (multiplica)', ReservationDpsMultiplier: 'multiplicador de reserva'
}
const arr = <T>(x: T[] | Record<string, never> | undefined): T[] => (Array.isArray(x) ? x : [])

export function explainView(e: Explanation): ExplainView {
  const fontes = arr(e.fontes)
  const TIPOS = [
    { tipo: 'BASE' as const, titulo: 'Base (soma)' },
    { tipo: 'INC' as const, titulo: 'Aumentado ou reduzido (% somados)' },
    { tipo: 'MORE' as const, titulo: 'Mais ou menos (% multiplicados)' }
  ]
  const config = arr(e.config)
  return {
    stat: e.stat,
    titulo: EXPLAIN_LABEL[e.stat],
    valor: e.value,
    pobVersion: e.pobVersion,
    skill: e.skill?.name ? gemPt(e.skill.name) ?? `${e.skill.name} (en)` : undefined,
    conta: arr(e.conta).map(contaLinePt),
    partes: arr(e.partes).map((p) => ({ nome: PARTE_PT[p.nome] ?? `${p.nome} (en)`, valor: p.valor, op: p.op === 'x' ? '×' : p.op })),
    grupos: TIPOS.map((t) => {
      const linhas = fontes.filter((f) => f.tipo === t.tipo).map((f) => ({ de: origemPt(f), mod: MOD_PT[f.mod] ?? `${f.mod} (en)`, valor: f.valor }))
      // o PoB soma BASE e INC; MORE ele multiplica com arredondamento próprio, e nos números da habilidade cada tipo de mod entra num lugar: sem total inventado
      const total = t.tipo !== 'MORE' && !e.skill ? linhas.reduce((a, l) => a + l.valor, 0) : undefined
      return { ...t, total, linhas: linhas.sort((a, b) => Math.abs(b.valor) - Math.abs(a.valor)) }
    }).filter((g) => g.linhas.length),
    config: config.filter((c) => !/^quest/.test(c.var)).map((c) => ({ rotulo: c.rotulo, valor: c.valor === 'true' ? 'ligada' : c.valor })),
    missoes: config.filter((c) => /^quest/.test(c.var)).map((c) => ({ rotulo: c.rotulo, valor: c.valor.replace(/\n\t?/g, ' · ') })),
    naoEntendidas: arr(e.naoEntendidas).map((n) => ({ onde: `${SLOT_PT[n.slot] ?? n.slot}: ${n.item}`, linha: n.linha })),
    danoPartes: danoPartesView(e.danoPartes),
    valorPoB: e.valorPoB
  }
}
