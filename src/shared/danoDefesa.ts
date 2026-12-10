// Fase 3: aba "Dano e defesa". Todos os números saem prontos do PoB (output da conta), contra o alvo escolhido.
// Aqui só ficam a ordem, o rótulo (glossário do app, não é texto do jogo) e a unidade. Número que o PoB não
// calculou para a build some da lista (não vira 0).
import type { AlvoInfo, EnemyType, ExplainStat, Golpes, StatKey, Stats, TipoDano } from './engine'
import { gameNum } from './numFormat'

export type Unidade = 'num' | 'pct' | 'mult' | 'seg' | 'porSeg'

export interface LinhaDD {
  stat: StatKey
  rotulo: string
  un: Unidade
  /** o número abre o "por que esse número?" */
  explica?: boolean
  /** some quando é 0 (ex.: sangramento numa build que não sangra) */
  someZero?: boolean
}

export interface SecaoDD { titulo: string; nota?: string; linhas: LinhaDD[] }

export const SECOES_DD: SecaoDD[] = [
  {
    titulo: 'Dano da habilidade principal',
    linhas: [
      { stat: 'CombinedDPS', rotulo: 'Dano por segundo (total)', un: 'num', explica: true },
      { stat: 'TotalDPS', rotulo: 'Dano por segundo dos acertos', un: 'num', explica: true },
      { stat: 'AverageHit', rotulo: 'Acerto médio', un: 'num', explica: true },
      { stat: 'AverageDamage', rotulo: 'Dano médio por uso (com a chance de acerto)', un: 'num', explica: true },
      { stat: 'Speed', rotulo: 'Usos por segundo', un: 'porSeg', explica: true },
      { stat: 'HitChance', rotulo: 'Chance de acerto', un: 'pct', explica: true },
      { stat: 'CritChance', rotulo: 'Chance de crítico', un: 'pct', explica: true },
      { stat: 'CritMultiplier', rotulo: 'Multiplicador de dano crítico', un: 'mult', explica: true },
      { stat: 'TotalDotDPS', rotulo: 'Dano contínuo por segundo (total)', un: 'num', someZero: true },
      { stat: 'IgniteDPS', rotulo: 'Incendiado: dano por segundo', un: 'num', explica: true, someZero: true },
      { stat: 'BleedDPS', rotulo: 'Sangramento: dano por segundo', un: 'num', explica: true, someZero: true },
      { stat: 'PoisonDPS', rotulo: 'Envenenado: dano por segundo', un: 'num', explica: true, someZero: true }
    ]
  },
  {
    titulo: 'Acerto médio por tipo de dano',
    nota: 'o PoB não mostra a conta destes números separados',
    linhas: [
      { stat: 'PhysicalHitAverage', rotulo: 'Físico', un: 'num', someZero: true },
      { stat: 'FireHitAverage', rotulo: 'Fogo', un: 'num', someZero: true },
      { stat: 'ColdHitAverage', rotulo: 'Frio', un: 'num', someZero: true },
      { stat: 'LightningHitAverage', rotulo: 'Raio', un: 'num', someZero: true },
      { stat: 'ChaosHitAverage', rotulo: 'Caos', un: 'num', someZero: true }
    ]
  },
  {
    titulo: 'Defesa',
    linhas: [
      { stat: 'Life', rotulo: 'Vida', un: 'num', explica: true },
      { stat: 'EnergyShield', rotulo: 'Escudo de energia', un: 'num', explica: true },
      { stat: 'TotalEHP', rotulo: 'Vida efetiva (EHP)', un: 'num', explica: true },
      { stat: 'TotalNumberOfHits', rotulo: 'Golpes do alvo aguentados', un: 'num', explica: true },
      { stat: 'EHPSurvivalTime', rotulo: 'Tempo vivo contra o alvo, sem recuperação', un: 'seg' },
      { stat: 'Armour', rotulo: 'Armadura', un: 'num', explica: true },
      { stat: 'Evasion', rotulo: 'Evasão', un: 'num', explica: true },
      { stat: 'MeleeEvadeChance', rotulo: 'Chance de evitar ataque corpo a corpo', un: 'pct', explica: true },
      { stat: 'ProjectileEvadeChance', rotulo: 'Chance de evitar ataque de projétil', un: 'pct', explica: true },
      { stat: 'SpellEvadeChance', rotulo: 'Chance de evitar feitiço', un: 'pct', explica: true },
      { stat: 'EffectiveBlockChance', rotulo: 'Chance de bloquear ataque', un: 'pct', explica: true },
      { stat: 'EffectiveSpellBlockChance', rotulo: 'Chance de bloquear feitiço', un: 'pct', explica: true },
      { stat: 'DeflectChance', rotulo: 'Chance de deflexão', un: 'pct', explica: true },
      { stat: 'StunThreshold', rotulo: 'Limite de atordoamento', un: 'num', explica: true },
      { stat: 'AilmentThreshold', rotulo: 'Limite de estados negativos', un: 'num' }
    ]
  },
  {
    titulo: 'Maior golpe aguentado',
    linhas: [
      { stat: 'PhysicalMaximumHitTaken', rotulo: 'Físico', un: 'num', explica: true },
      { stat: 'FireMaximumHitTaken', rotulo: 'Fogo', un: 'num', explica: true },
      { stat: 'ColdMaximumHitTaken', rotulo: 'Frio', un: 'num', explica: true },
      { stat: 'LightningMaximumHitTaken', rotulo: 'Raio', un: 'num', explica: true },
      { stat: 'ChaosMaximumHitTaken', rotulo: 'Caos', un: 'num', explica: true }
    ]
  },
  {
    titulo: 'Resistências',
    linhas: [
      { stat: 'FireResist', rotulo: 'Fogo', un: 'pct', explica: true },
      { stat: 'ColdResist', rotulo: 'Frio', un: 'pct', explica: true },
      { stat: 'LightningResist', rotulo: 'Raio', un: 'pct', explica: true },
      { stat: 'ChaosResist', rotulo: 'Caos', un: 'pct', explica: true }
    ]
  },
  {
    titulo: 'Recuperação e movimento',
    linhas: [
      { stat: 'LifeRegenRecovery', rotulo: 'Regeneração de vida', un: 'porSeg', explica: true },
      { stat: 'ManaRegenRecovery', rotulo: 'Regeneração de mana', un: 'porSeg', explica: true },
      { stat: 'EnergyShieldRegenRecovery', rotulo: 'Regeneração de escudo', un: 'porSeg', explica: true, someZero: true },
      { stat: 'EnergyShieldRecharge', rotulo: 'Recarga do escudo', un: 'porSeg', explica: true, someZero: true },
      { stat: 'EnergyShieldRechargeDelay', rotulo: 'Espera até a recarga do escudo', un: 'seg' },
      { stat: 'LifeLeechGainRate', rotulo: 'Vida por roubo', un: 'porSeg', someZero: true },
      { stat: 'ManaLeechGainRate', rotulo: 'Mana por roubo', un: 'porSeg', someZero: true },
      { stat: 'EffectiveMovementSpeedMod', rotulo: 'Velocidade de movimento', un: 'mult', explica: true }
    ]
  }
]

/** "Dano do inimigo por golpe" no cartão do alvo: o que o PoB usa na vida efetiva e no tempo vivo */
export const DANO_INIMIGO: { stat: StatKey; rotulo: string }[] = [
  { stat: 'PhysicalEnemyDamage', rotulo: 'Físico' }, { stat: 'FireEnemyDamage', rotulo: 'Fogo' },
  { stat: 'ColdEnemyDamage', rotulo: 'Frio' }, { stat: 'LightningEnemyDamage', rotulo: 'Raio' },
  { stat: 'ChaosEnemyDamage', rotulo: 'Caos' }
]

/** As 4 opções do PoB. Rótulo do app; entre parênteses, o texto do PoB (inglês). */
export const ALVO_LABEL: Record<EnemyType, { pt: string; pob: string }> = {
  None: { pt: 'Inimigo comum', pob: 'No' },
  Boss: { pt: 'Chefe', pob: 'Standard Boss' },
  Pinnacle: { pt: 'Chefe guardião ou pináculo', pob: 'Guardian/Pinnacle Boss' },
  Uber: { pt: 'Chefe pináculo uber', pob: 'Uber Pinnacle Boss' }
}

export function alvoNome(t: EnemyType | undefined): string {
  return t ? ALVO_LABEL[t].pt : 'sem dado'
}

const VALOR_ALVO: { k: string; rotulo: string; un: Unidade }[] = [
  { k: 'resistFogo', rotulo: 'Resistência a fogo', un: 'pct' }, { k: 'resistFrio', rotulo: 'Resistência a frio', un: 'pct' },
  { k: 'resistRaio', rotulo: 'Resistência a raio', un: 'pct' }, { k: 'resistCaos', rotulo: 'Resistência a caos', un: 'pct' },
  { k: 'armadura', rotulo: 'Armadura', un: 'num' }, { k: 'evasao', rotulo: 'Evasão', un: 'num' }
]

export function fmtUn(v: number | undefined, un: Unidade): string {
  const n = gameNum(v)
  if (v === undefined || !Number.isFinite(v)) return n
  if (un === 'pct') return `${n}%`
  if (un === 'mult') return `×${n.replace(/^(\d+) \[(.+)\]$/, '$2')}`
  if (un === 'seg') return `${n} s`
  if (un === 'porSeg') return `${n}/s`
  return n
}

export interface LinhaView { stat: StatKey; rotulo: string; valor: string; explica: boolean }
export interface SecaoView { titulo: string; nota?: string; linhas: LinhaView[] }

/** Seções com só os números que o PoB calculou para esta build */
export function danoDefesaView(stats: Stats): SecaoView[] {
  return SECOES_DD.map((s) => ({
    titulo: s.titulo,
    nota: s.nota,
    linhas: s.linhas
      .filter((l) => typeof stats[l.stat] === 'number' && !(l.someZero && stats[l.stat] === 0))
      .map((l) => ({ stat: l.stat, rotulo: l.rotulo, valor: fmtUn(stats[l.stat], l.un), explica: !!l.explica }))
  })).filter((s) => s.linhas.length > 0)
}

export interface AlvoView {
  nome: string
  pob?: string
  nivel: string
  valores: { rotulo: string; valor: string; origem: string }[]
  dano: { rotulo: string; valor: string }[]
  critico?: string
}

export function alvoView(a: AlvoInfo | undefined, stats: Stats): AlvoView {
  const t = a?.tipo
  return {
    nome: alvoNome(t),
    pob: t ? ALVO_LABEL[t].pob : undefined,
    nivel: a?.nivel !== undefined ? `${gameNum(a.nivel)}${a.nivelDaConfig ? ' (da Configuração do PoB)' : ' (padrão do PoB)'}` : 'sem dado',
    valores: VALOR_ALVO.map((v) => ({
      rotulo: v.rotulo,
      valor: fmtUn(a?.valores?.[v.k], v.un),
      origem: a?.valores?.[v.k] === undefined ? '' : a.daConfig?.[v.k] ? 'da Configuração do PoB' : 'padrão do PoB para este alvo'
    })),
    dano: DANO_INIMIGO.filter((d) => typeof stats[d.stat] === 'number').map((d) => ({ rotulo: d.rotulo, valor: gameNum(stats[d.stat]) })),
    critico: typeof stats.EnemyCritChance === 'number' ? fmtUn(stats.EnemyCritChance, 'pct') : undefined
  }
}

/** rótulos do "por que esse número?" para os números da aba */
export const DD_EXPLAIN_LABEL: Partial<Record<ExplainStat, string>> = Object.fromEntries(
  SECOES_DD.flatMap((s) => s.linhas.filter((l) => l.explica).map((l) => [l.stat, s.titulo === 'Maior golpe aguentado' ? `Maior golpe aguentado: ${l.rotulo.toLowerCase()}` : s.titulo === 'Resistências' ? `Resistência a ${l.rotulo.toLowerCase()}` : l.rotulo]))
)

const TIPO_PT: Record<TipoDano, string> = { Physical: 'Físico', Fire: 'Fogo', Cold: 'Frio', Lightning: 'Raio', Chaos: 'Caos' }

export interface GolpeLinha { tipo: string; golpes: string; semEvitar: string; dano: string; tomado: string; umGolpe: boolean }
export interface GolpesView { misto: { golpes: string; semEvitar: string; tempo: string; umGolpe: boolean }; tipos: GolpeLinha[] }

/** Fase 4a. "infinito" = o alvo não tem esse tipo de dano (o PoB dá infinito). umGolpe = um golpe derruba (menos de 1 golpe aguentado). */
export function golpesView(g: Golpes): GolpesView {
  const n = (v: number | undefined, semDano: boolean): string => (v === undefined ? (semDano ? 'o alvo não tem esse dano' : 'sem dado') : gameNum(v))
  const tipos = Array.isArray(g.tipos) ? g.tipos : []
  return {
    misto: {
      golpes: n(g.misto.golpes, false), semEvitar: n(g.misto.semEvitar, false), tempo: fmtUn(g.misto.tempo, 'seg'),
      umGolpe: typeof g.misto.semEvitar === 'number' && g.misto.semEvitar < 1
    },
    tipos: tipos.map((t) => {
      const semDano = t.danoPorGolpe === 0
      return {
        tipo: TIPO_PT[t.tipo] ?? `${t.tipo} (en)`,
        golpes: n(t.golpes, semDano), semEvitar: n(t.semEvitar, semDano),
        dano: gameNum(t.danoPorGolpe), tomado: gameNum(t.tomadoPorGolpe),
        umGolpe: typeof t.semEvitar === 'number' && t.semEvitar < 1
      }
    })
  }
}
