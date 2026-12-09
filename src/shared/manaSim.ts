// Simulação simples de mana em combate, só com números do PoB do personagem importado:
// mana livre (ManaUnreserved), regeneração por segundo (ManaRegenRecovery), custo por uso (ManaCost) e usos por
// segundo (Speed). Não conta frascos, mana ganha por acerto/abate nem outras recuperações (o PoB não soma aqui).
// ESCOLHA DO APP: no conjunto, supõe usar uma de cada habilidade por vez, alternando, cada uma na velocidade dela.

export interface ManaUse {
  cost?: number
  /** usos por segundo */
  speed?: number
}

export interface ManaSim {
  /** usos (ou rodadas, no conjunto) seguidos até a mana não pagar o próximo; Infinity = a regeneração sustenta */
  uses?: number
  /** segundos usando sem parar até esgotar; Infinity = sustenta */
  seconds?: number
  /** segundos para regenerar o custo de um uso (ou de uma rodada) */
  regenOneUse?: number
  /** segundos para encher a mana livre do zero */
  regenFull?: number
}

export function manaSim(pool: number | undefined, regen: number | undefined, list: ManaUse[]): ManaSim {
  const ok = (v?: number): v is number => typeof v === 'number' && Number.isFinite(v)
  if (!list.length || !list.every((u) => ok(u.cost))) return {}
  const cost = list.reduce((a, u) => a + u.cost!, 0)
  const out: ManaSim = {}
  if (ok(regen) && regen > 0) {
    out.regenOneUse = cost / regen
    if (ok(pool)) out.regenFull = pool / regen
  }
  if (cost <= 0) return { ...out, uses: Infinity, seconds: Infinity }
  if (!ok(pool) || !list.every((u) => ok(u.speed) && u.speed! > 0)) return out
  const time = list.reduce((a, u) => a + 1 / u.speed!, 0)
  const drain = cost - (ok(regen) ? regen : 0) * time
  if (drain <= 0) return { ...out, uses: Infinity, seconds: Infinity }
  const uses = pool < cost ? 0 : Math.floor((pool - cost) / drain) + 1
  return { ...out, uses, seconds: uses * time }
}
