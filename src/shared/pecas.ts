// Fase 15e: peças-chave da build de referência. O motor tira cada peça sozinha (e cada par candidato) e devolve os
// números do PoB; aqui só se fazem as contas de leitura, sem número novo.
//   Peso de uma peça = quanto ela rende hoje: com ela / sem ela − 1 (dano da habilidade X e golpes aguentados).
//   Par (A, B) = quanto A rende com B na build e quanto rende sem B (tirando B antes). Se A rende bem mais com B,
//   as duas se completam (sinergia). Se rende bem mais sem B, as duas mexem no mesmo número (se sobrepõem).
//   Peças independentes só multiplicam: A rende o mesmo com ou sem B (fator 1).
export interface Medida { dps?: number; golpes?: number; Life?: number; EnergyShield?: number; Mana?: number; FireResist?: number; ColdResist?: number; LightningResist?: number; ChaosResist?: number }
export type PecaTipo = 'item' | 'suporte' | 'habilidade' | 'notavel' | 'chave' | 'ascensao'
export interface Peca {
  id: string; tipo: PecaTipo; nome: string; slot?: string; raridade?: string; semDado?: string[] | Record<string, never>; raw?: string
  gemId?: string; nivel?: number; gems?: { id: string; level?: number; quality?: number }[] | Record<string, never>; daItem?: boolean
  noId?: number; ascensao?: string; sem?: Medida; nota?: number; erro?: string
  /** preenchidos pelo app */ nomePt?: string
}
export interface ParMotor { a: string; b: string; estado?: string; estadoPt?: string; linha?: string; sem: Medida }
export interface PecasResult { base: Medida; pecas: Peca[] | Record<string, never>; pares: ParMotor[] | Record<string, never>; candidatos: number }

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
    const l: ParLeitura = { a: par.a, b: par.b, estadoPt: par.estadoPt, linha: par.linha, medida: k,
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
