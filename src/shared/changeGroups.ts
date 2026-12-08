/**
 * Mudanças de um item contra o equipado, em faixas por categoria e duas colunas: ganha | perde.
 * Layout aprovado pelo Leandro em 08/12: ataque, defesa, resistências, atributos e recursos (mana, spirit),
 * sempre nessa ordem; só aparecem as categorias que mudam; o aviso de quebra fica na coluna "perde"
 * da categoria que o causa (falta de atributo, custo de mana/vida, resistência que sai do cap, skill desligada).
 */
export type ChangeGroup = 'ataque' | 'defesa' | 'resist' | 'atributos'

export const GROUP_LABEL: Record<ChangeGroup, string> = {
  ataque: 'Ataque',
  defesa: 'Defesa',
  resist: 'Resist.',
  atributos: 'Atributos'
}

const ORDER: ChangeGroup[] = ['ataque', 'defesa', 'resist', 'atributos']

export function groupOf(line: string): ChangeGroup {
  const l = line.toLowerCase()
  if (l.startsWith('⚠')) {
    if (l.includes('desliga')) return 'ataque'
    if (/fogo|frio|raio|caos/.test(l)) return 'resist'
    return 'atributos'
  }
  if (/fogo|frio|raio|caos/.test(l) && l.includes('%')) return 'resist'
  if (/força|destreza|inteligência|spirit|mana/.test(l)) return 'atributos'
  if (/dps|crítico|velocidade/.test(l)) return 'ataque'
  return 'defesa'
}

/** 1 = ganha, -1 = perde, 0 = sem sinal (pelo sinal ou seta que o app escreveu) */
export function toneOf(line: string): 1 | -1 | 0 {
  if (line.startsWith('⚠')) return -1
  if (/^▲|^\+/.test(line)) return 1
  if (/^▼|^−|^-/.test(line)) return -1
  return 0
}

export interface ChangeBand {
  group: ChangeGroup
  label: string
  /** o que soma (e linhas sem sinal, como "DPS: sem dado") */
  gains: string[]
  /** o que reduz; avisos de quebra primeiro */
  losses: string[]
}

export function groupChanges(lines: string[]): ChangeBand[] {
  const out = ORDER.map((g): ChangeBand => ({ group: g, label: GROUP_LABEL[g], gains: [], losses: [] }))
  for (const l of lines) {
    if (l === 'sem mudança') continue
    const band = out[ORDER.indexOf(groupOf(l))]!
    if (toneOf(l) < 0) band.losses.push(l)
    else band.gains.push(l)
  }
  for (const b of out) b.losses = [...b.losses.filter((l) => l.startsWith('⚠')), ...b.losses.filter((l) => !l.startsWith('⚠'))]
  return out.filter((b) => b.gains.length + b.losses.length > 0)
}
