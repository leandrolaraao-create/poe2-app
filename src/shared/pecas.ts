// Fase 15e: peças-chave da build de referência. O motor tira cada peça sozinha (e cada par candidato) e devolve os
// números do PoB; aqui só se fazem as contas de leitura, sem número novo.
//   Peso de uma peça = quanto ela rende hoje: com ela / sem ela − 1 (dano da habilidade X e golpes aguentados).
//   Par (A, B) = quanto A rende com B na build e quanto rende sem B (tirando B antes). Se A rende bem mais com B,
//   as duas se completam (sinergia). Se rende bem mais sem B, as duas mexem no mesmo número (se sobrepõem).
//   Peças independentes só multiplicam: A rende o mesmo com ou sem B (fator 1).
import { gameTermsEn } from './gameTerms'
export interface Medida {
  dps?: number; golpes?: number; Life?: number; EnergyShield?: number; Mana?: number; FireResist?: number; ColdResist?: number; LightningResist?: number; ChaosResist?: number
  /** outros números do PoB que uma peça pode mexer sozinha (auditoria 12/12) */
  mais?: Partial<Record<MaisKey, number>> | Record<string, never>
  /** atributo que fica faltando para os requisitos: { Int: { req, tem } } */
  reqFalta?: Partial<Record<'Str' | 'Dex' | 'Int', { req: number; tem: number }>>
}
export type PecaTipo = 'item' | 'suporte' | 'habilidade' | 'notavel' | 'chave' | 'ascensao'
export interface Peca {
  id: string; tipo: PecaTipo; nome: string; slot?: string; raridade?: string; semDado?: string[] | Record<string, never>; raw?: string
  gemId?: string; nivel?: number; gems?: { id: string; level?: number; quality?: number }[] | Record<string, never>; daItem?: boolean
  noId?: number; ascensao?: string; sem?: Medida; nota?: number; erro?: string
  /** nós que só se ligam por este (caminho, nó de escolha) e a build sem o nó e sem eles */
  junto?: { id: number; nome: string }[]; semJunto?: Medida
  /** grupos de habilidade que existem por causa da peça e saem junto */
  skillsJunto?: string[]
  /** 0.1.91 (P2): habilitadora: estados que a peça produz e que outra linha da build consome */
  habilita?: { var: string; rotulo: string; consumidores: string[] }[] | Record<string, never>
  /** nó do conjunto de arma 1 ou 2 */
  conjunto?: number
  /** frasco/patuá desligado na conta do PoB */
  desligado?: boolean
  /** stats do jogo da gema de suporte que o PoB não calcula (ids do jogo) */
  statsSemDado?: string[]
  /** preenchidos pelo app */ nomePt?: string
}
export interface ParMotor { a: string; b: string; estado?: string; estadoPt?: string; linha?: string; sem: Medida }
export interface LinhaManual { texto: string; entende: boolean; sem?: Medida }
export interface CaixaPeso { var: string; rotulo: string; valor: boolean | number; sem: Medida }
export interface PecasResult {
  base: Medida; pecas: Peca[] | Record<string, never>; pares: ParMotor[] | Record<string, never>; candidatos: number
  /** Custom Modifiers da Configuração: texto livre de quem fez a build, sem fonte do jogo */
  manuais?: { sem: Medida; linhas: LinhaManual[] | Record<string, never> }
  /** caixas ligadas da Configuração e a build sem cada uma */
  caixas?: CaixaPeso[] | Record<string, never>
  /** conjunto de arma que o PoB usa na conta; grupos marcados só no conjunto 2 */
  conjuntoPob?: number; gruposSoConjunto2?: number
  /** "# de totens" da Configuração x limite que o PoB calcula */
  totens?: { config: number; limitePob: number; dobroNaoCalculado?: boolean }
}

/** auditoria 12/12: números a mais que a medida olha, com o nome em português; menor = quanto menor, melhor */
export const MAIS: Record<string, { pt: string; menor?: boolean }> = {
  Spirit: { pt: 'spirit' }, SpiritUnreserved: { pt: 'spirit livre' }, ManaUnreserved: { pt: 'mana livre' }, LifeUnreserved: { pt: 'vida livre' },
  ManaRegenRecovery: { pt: 'regeneração de mana' }, LifeRegenRecovery: { pt: 'regeneração de vida' }, EnergyShieldRegenRecovery: { pt: 'regeneração de escudo de energia' },
  EHPSurvivalTime: { pt: 'tempo de sobrevivência' }, TotalEHP: { pt: 'vida efetiva' }, Armour: { pt: 'armadura' }, Evasion: { pt: 'evasão' },
  EffectiveMovementSpeedMod: { pt: 'velocidade de movimento' }, ManaCost: { pt: 'custo de mana', menor: true }, ManaPerSecondCost: { pt: 'custo de mana por segundo', menor: true },
  Speed: { pt: 'velocidade de uso' }, CritChance: { pt: 'chance de crítico' }, TotemLife: { pt: 'vida do totem' }, TotemPlacementTime: { pt: 'tempo para pôr o totem', menor: true },
  TotemDurationMod: { pt: 'duração do totem' }, ActiveTotemLimit: { pt: 'limite de totens' }, LifeLeechGainRate: { pt: 'roubo de vida' }, ManaLeechGainRate: { pt: 'roubo de mana' },
  StunThreshold: { pt: 'limite de atordoamento' }, AilmentThreshold: { pt: 'limite de ailment' },
}
export type MaisKey = keyof typeof MAIS

/** o que a peça rende nos números a mais (com ela / sem ela − 1, sinal trocado quando menor é melhor) */
export function rendeMais(base: Medida, sem?: Medida): { key: string; pt: string; pct: number }[] {
  const out: { key: string; pt: string; pct: number }[] = []
  const b = (base.mais ?? {}) as Record<string, number>, s = (sem?.mais ?? {}) as Record<string, number>
  for (const [k, info] of Object.entries(MAIS)) {
    const com = b[k], sm = s[k]
    if (typeof com !== 'number' || typeof sm !== 'number' || Math.abs(com - sm) <= 1e-9 * Math.max(1, Math.abs(com))) continue
    const r = info.menor ? rende(sm, com) : rende(com, sm)
    if (r !== undefined) out.push({ key: k, pt: info.pt, pct: r })
  }
  return out.sort((x, y) => Math.abs(y.pct) - Math.abs(x.pct))
}

export type MotivoZero = 'outros' | 'caminho' | 'semDado' | 'conjunto2' | 'desligado' | 'nada'
/** Para peça que não mexe no dano nem nos golpes: por quê. Uma peça só é "não rende nada que o PoB calcule" se
 * não mexe em nenhum número medido, não é caminho para outros nós, não tem linha sem dado, não é do conjunto de arma 2
 * e não está desligada. */
export function motivoZero(base: Medida, p: Peca): MotivoZero[] | undefined {
  if (!p.sem) return undefined
  const igual = (a?: number, b?: number) => a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a)))
  const outros = ['Life', 'EnergyShield', 'Mana', 'FireResist', 'ColdResist', 'LightningResist', 'ChaosResist'] as const
  if (!igual(base.dps, p.sem.dps) || !igual(base.golpes, p.sem.golpes)) return undefined
  const m: MotivoZero[] = []
  if (rendeMais(base, p.sem).length || outros.some((k) => !igual(base[k], p.sem![k])) || p.sem.reqFalta) m.push('outros')
  if (p.junto?.length && p.semJunto && (!igual(base.dps, p.semJunto.dps) || !igual(base.golpes, p.semJunto.golpes) || rendeMais(base, p.semJunto).length)) m.push('caminho')
  if ((Array.isArray(p.semDado) && p.semDado.length) || p.statsSemDado?.length) m.push('semDado')
  if (p.conjunto === 2) m.push('conjunto2')
  if (p.desligado) m.push('desligado')
  return m.length ? m : ['nada']
}

/** quanto a peça rende hoje, em %: com ela / sem ela − 1. Sem dado se o número some (0 ou ausente). */
export function rende(com?: number, sem?: number): number | undefined {
  if (typeof com !== 'number' || typeof sem !== 'number') return undefined
  if (sem <= 0) return com > 0 ? Infinity : undefined
  return (com / sem - 1) * 100
}

export interface ParLeitura {
  a: string; b: string; estadoPt?: string; linha?: string; medida: 'dps' | 'golpes'
  /** quanto A rende com B e sem B; idem para B */
  aCom?: number; aSem?: number; bCom?: number; bSem?: number
  /** fator do par: (1 + A com B) / (1 + A sem B), que é o mesmo para B. 1 = independentes (só multiplicam) */
  fator: number
  tipo: 'sinergia' | 'sobrepoe' | 'independente'
}
/** 5%: abaixo disso o par é tratado como independente */
const LIMITE = 0.05

export function lerPar(base: Medida, pa: Peca, pb: Peca, par: ParMotor): ParLeitura | undefined {
  let melhor: ParLeitura | undefined
  for (const k of ['dps', 'golpes'] as const) {
    const b0 = base[k], ra = pa.sem?.[k], rb = pb.sem?.[k], rab = par.sem[k]
    if (![b0, ra, rb, rab].every((v) => typeof v === 'number') || !b0 || !ra || !rb) continue
    // tirar as duas zera, mas cada uma sozinha não: uma cobre a outra (fator 0)
    const fator = rab! > 0 ? (b0 * rab!) / (ra! * rb!) : 0
    const l: ParLeitura = { a: par.a, b: par.b, estadoPt: gameTermsEn() ? par.estado ?? par.estadoPt : par.estadoPt, linha: par.linha, medida: k,
      aCom: rende(b0, ra), aSem: rende(rb, rab), bCom: rende(b0, rb), bSem: rende(ra, rab), fator,
      tipo: fator >= 1 + LIMITE ? 'sinergia' : fator <= 1 - LIMITE ? 'sobrepoe' : 'independente' }
    const forca = (x: ParLeitura) => (x.fator > 0 ? Math.abs(Math.log(x.fator)) : Infinity)
    if (!melhor || forca(l) > forca(melhor)) melhor = l
  }
  return melhor
}

/** peças da que mais pesa para a que menos pesa (pela nota; sem nota no fim) e os pares lidos, os mais fortes antes */
export function lerPecas(r: PecasResult): { pecas: Peca[]; pares: ParLeitura[] } {
  const pecas = (Array.isArray(r.pecas) ? r.pecas : []).slice().sort((x, y) => (x.nota ?? Infinity) - (y.nota ?? Infinity) || x.id.localeCompare(y.id))
  const porId = new Map(pecas.map((p) => [p.id, p]))
  const forca = (x: ParLeitura) => (x.fator > 0 ? Math.abs(Math.log(x.fator)) : Infinity)
  const pares = (Array.isArray(r.pares) ? r.pares : []).flatMap((p) => {
    const a = porId.get(p.a), b = porId.get(p.b)
    const l = a && b && a.sem && b.sem ? lerPar(r.base, a, b, p) : undefined
    return l && l.tipo !== 'independente' ? [l] : []
  }).sort((x, y) => forca(y) - forca(x) || x.a.localeCompare(y.a))
  return { pecas, pares }
}
