import { useNote, type ItemEvaluation, type Verdict } from './evaluate'
import { notaCurta } from './nota'
import { motivosDe, subOf, type Sub } from './ranking'

export const SLOT_PT: Record<string, string> = {
  'Weapon 1': 'Arma 1', 'Weapon 2': 'Arma 2', Helmet: 'Elmo', 'Body Armour': 'Peitoral', Gloves: 'Luvas', Boots: 'Botas',
  Amulet: 'Amuleto', 'Ring 1': 'Anel 1', 'Ring 2': 'Anel 2', 'Ring 3': 'Anel 3', Belt: 'Cinto',
  'Flask 1': 'Frasco 1', 'Flask 2': 'Frasco 2', 'Charm 1': 'Patuá 1', 'Charm 2': 'Patuá 2', 'Charm 3': 'Patuá 3'
}

export interface SealContent {
  verdict: Verdict
  title?: string
  lines: string[]
  /** U5 (Leandro 17/12): o veredito em palavras, com a mesma regra da janela de análise, e o tom da cor */
  palavra?: string
  tom?: Sub
}

/** Veredito em palavras para o selo. Com dois slots (anéis, armas de uma mão), vale o melhor deles. */
export function palavraSelo(ev: ItemEvaluation): { palavra: string; tom: Sub } | undefined {
  if (!ev.slots.length) return undefined
  const multi = ev.slots.length > 1
  const subs = ev.slots.map((s) => ({ s, sub: subOf(s) }))
  const nome = (slot: string) => (multi ? ` que o ${SLOT_PT[slot] ?? slot}` : '')
  const mot = (x: (typeof subs)[number]) => { const m = motivosDe(x.s, x.sub)[0]; return m ? ` (${m})` : '' }
  const agora = subs.find((x) => x.sub === 'agora')
  if (agora) return { palavra: `▲ MELHOR${nome(agora.s.slot)}: equipe${mot(agora)}`, tom: 'agora' }
  const futuro = subs.find((x) => x.sub === 'futuro')
  if (futuro) return { palavra: `🔒 MELHOR${nome(futuro.s.slot)} QUANDO PUDER USAR: guarde`, tom: 'futuro' }
  const neutro = subs.find((x) => x.sub === 'neutro')
  if (neutro) return { palavra: `◆ SEM GANHO CLARO: não precisa trocar`, tom: 'neutro' }
  return { palavra: "▼ PIOR: não equipe", tom: "pior" }
}

/** Uma linha por slot comparado (anéis e armas de uma mão têm dois). */
export function sealContent(ev: ItemEvaluation, skippedLines: number): SealContent {
  const multi = ev.slots.length > 1
  // fase 4b: a nota vai no título (um slot) ou na frente da linha de cada slot
  const lines = ev.slots.map((s) => (multi ? `${SLOT_PT[s.slot] ?? s.slot}${s.nota ? ` (${notaCurta(s.nota)})` : ''}: ` : '') + s.seal.join(' · '))
  const first = ev.slots[0]
  const u = first?.usability
  if (u?.canUse === false) lines.push('Ainda não pode usar: ' + useNote(u))
  if (skippedLines > 0) lines.push(`${skippedLines} linha(s) sem dado (não entraram na conta)`)
  // Veredito do selo: um slot só = o dele; dois slots = verde só se os dois melhoram, vermelho só se os dois pioram.
  const vs = ev.slots.map((s) => s.verdict)
  let verdict: Verdict = vs[0] ?? 'sem-dado'
  if (multi) verdict = vs.every((v) => v === vs[0]) ? vs[0]! : 'misto'
  return { verdict, title: multi ? undefined : `contra ${SLOT_PT[first!.slot] ?? first!.slot}${first!.nota ? ` · ${notaCurta(first!.nota)}` : ''}`, lines, ...palavraSelo(ev) }
}
