import type { ItemEvaluation, Verdict } from './evaluate'

export const SLOT_PT: Record<string, string> = {
  'Weapon 1': 'Arma 1', 'Weapon 2': 'Arma 2', Helmet: 'Elmo', 'Body Armour': 'Peitoral', Gloves: 'Luvas', Boots: 'Botas',
  Amulet: 'Amuleto', 'Ring 1': 'Anel 1', 'Ring 2': 'Anel 2', 'Ring 3': 'Anel 3', Belt: 'Cinto',
  'Flask 1': 'Frasco 1', 'Flask 2': 'Frasco 2', 'Charm 1': 'Patuá 1', 'Charm 2': 'Patuá 2', 'Charm 3': 'Patuá 3'
}

export interface SealContent {
  verdict: Verdict
  title?: string
  lines: string[]
}

/** Uma linha por slot comparado (anéis e armas de uma mão têm dois). */
export function sealContent(ev: ItemEvaluation, skippedLines: number): SealContent {
  const multi = ev.slots.length > 1
  const lines = ev.slots.map((s) => (multi ? `${SLOT_PT[s.slot] ?? s.slot}: ` : '') + s.seal.join(' · '))
  const first = ev.slots[0]
  const u = first?.usability
  if (u?.canUse === false) {
    const parts: string[] = []
    if (u.levelsToGo) parts.push(`libera em ${u.levelsToGo} nível(is)`)
    for (const m of u.missingAttrs) parts.push(`falta ${m.need - m.have} ${m.attr === 'Str' ? 'For' : m.attr === 'Dex' ? 'Des' : 'Int'}`)
    lines.push('Ainda não pode usar: ' + parts.join(', '))
  }
  if (skippedLines > 0) lines.push(`${skippedLines} linha(s) sem dado (não entraram na conta)`)
  // Veredito do selo: um slot só = o dele; dois slots = verde só se os dois melhoram, vermelho só se os dois pioram.
  const vs = ev.slots.map((s) => s.verdict)
  let verdict: Verdict = vs[0] ?? 'sem-dado'
  if (multi) verdict = vs.every((v) => v === vs[0]) ? vs[0]! : 'misto'
  return { verdict, title: multi ? undefined : `vs ${SLOT_PT[first!.slot] ?? first!.slot}`, lines }
}
