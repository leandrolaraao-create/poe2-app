// Ícones simples desenhados para o app (traço 1.6, 24x24, cor = currentColor). Sem arte do jogo.

/** caminhos SVG por slot (nome do PoB) */
export const SLOT_ICON: Record<string, string> = {
  weapon: 'M5 19l3-3M7 21l-4-4M6 15L17 4h3v3L9 18M14 7l3 3',
  offhand: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z',
  helmet: 'M4 15a8 8 0 0 1 16 0v3h-5v-3h-6v3H4z M12 7v4',
  body: 'M8 3l4 2 4-2 4 4-3 3v11H7V10L4 7z',
  gloves: 'M7 21v-7l-2-4 1-1 3 3V5a1 1 0 0 1 2 0v6-7a1 1 0 0 1 2 0v7-6a1 1 0 0 1 2 0v7-4a1 1 0 0 1 2 0v8l-2 5z',
  boots: 'M8 3h5v10l6 3v4H6l1-6z M6 20h13',
  amulet: 'M6 3l6 9 6-9 M12 12a4 4 0 1 1 0 8 4 4 0 0 1 0-8z',
  ring: 'M12 8a6 6 0 1 1 0 12 6 6 0 0 1 0-12z M9 3h6l-3 5z',
  belt: 'M3 10h18v4H3z M10 9h4v6h-4z',
  flask: 'M9 3h6 M10 3v5l-4 7a4 4 0 0 0 4 6h4a4 4 0 0 0 4-6l-4-7V3 M7 15h10',
  charm: 'M12 3l3 6 6 1-4 4 1 7-6-3-6 3 1-7-4-4 6-1z'
}

export function slotIcon(slot: string): string {
  if (/^Weapon 1/.test(slot)) return SLOT_ICON.weapon!
  if (/^Weapon 2/.test(slot)) return SLOT_ICON.offhand!
  if (slot === 'Helmet') return SLOT_ICON.helmet!
  if (slot === 'Body Armour') return SLOT_ICON.body!
  if (slot === 'Gloves') return SLOT_ICON.gloves!
  if (slot === 'Boots') return SLOT_ICON.boots!
  if (slot === 'Amulet') return SLOT_ICON.amulet!
  if (/^Ring/.test(slot)) return SLOT_ICON.ring!
  if (slot === 'Belt') return SLOT_ICON.belt!
  if (/^Flask/.test(slot)) return SLOT_ICON.flask!
  return SLOT_ICON.charm!
}

/** ícones das estatísticas, pelo rótulo usado nas linhas ("▲ +120 armadura") */
export const STAT_ICON: Record<string, string> = {
  dps: 'M13 2L4 14h7l-1 8 9-12h-7z',
  vida: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z',
  es: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z M12 8v8 M8 12h8',
  ehp: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z',
  golpe: 'M4 14l6-6 3 3 7-7 M14 4h6v6',
  spirit: 'M12 3c3 4 5 6 5 9a5 5 0 0 1-10 0c0-3 2-5 5-9z',
  mana: 'M12 3l5 8a5 5 0 1 1-10 0z',
  armadura: 'M5 5h14v6c0 5-3 8-7 10-4-2-7-5-7-10z',
  evasao: 'M4 12c3-5 13-5 16 0-3 5-13 5-16 0z M12 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4z',
  velocidade: 'M4 17a8 8 0 1 1 16 0 M12 17l4-6',
  critico: 'M12 2l2.5 7.5H22l-6 4.5 2.3 7.5L12 17l-6.3 4.5L8 14 2 9.5h7.5z',
  bloqueio: 'M5 4h14v8c0 4-3 7-7 9-4-2-7-5-7-9z M5 10h14',
  custo: 'M12 3l5 8a5 5 0 1 1-10 0z M9 14h6',
  resist: 'M12 2c2 4 6 6 6 11a6 6 0 0 1-12 0c0-5 4-7 6-11z',
  cadeado: 'M7 11V8a5 5 0 0 1 10 0v3 M5 11h14v10H5z',
  aviso: 'M12 3l10 18H2z M12 10v5 M12 18v.5',
  atributo: 'M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z'
}

/** escolhe o ícone de uma linha do selo pelo texto (o texto é do próprio app) */
export function lineIcon(line: string): string {
  const l = line.toLowerCase()
  if (l.startsWith('⚠')) return STAT_ICON.aviso!
  if (l.includes('dps')) return STAT_ICON.dps!
  if (l.includes('vida')) return STAT_ICON.vida!
  if (/\bes\b/.test(l)) return STAT_ICON.es!
  if (l.includes('ehp')) return STAT_ICON.ehp!
  if (l.includes('golpe')) return STAT_ICON.golpe!
  if (l.includes('spirit')) return STAT_ICON.spirit!
  if (/força|destreza|inteligência/.test(l)) return STAT_ICON.atributo!
  if (l.includes('custo de mana')) return STAT_ICON.custo!
  if (l.includes('mana')) return STAT_ICON.mana!
  if (l.includes('armadura')) return STAT_ICON.armadura!
  if (l.includes('evasão')) return STAT_ICON.evasao!
  if (l.includes('velocidade')) return STAT_ICON.velocidade!
  if (l.includes('crítico')) return STAT_ICON.critico!
  if (l.includes('bloqueio')) return STAT_ICON.bloqueio!
  if (/fogo|frio|raio|caos/.test(l)) return STAT_ICON.resist!
  return STAT_ICON.dps!
}

/** tom da linha: ganho, perda ou neutro (pelo sinal/seta que o app escreveu) */
export function lineTone(line: string): 'ganho' | 'perda' | 'aviso' | '' {
  if (line.startsWith('⚠')) return 'aviso'
  // U5: a seta manda (custo de mana: "▼ +5 custo de mana" é perda, apesar do "+")
  if (line.startsWith('▼')) return 'perda'
  if (line.startsWith('▲')) return 'ganho'
  if (/^\+|^\S+ \+|→.*\(cap\)/.test(line)) return 'ganho'
  if (/^−|^-/.test(line)) return 'perda'
  const m = /(−?-?\d+)%→(−?-?\d+)%/.exec(line)
  if (m) {
    const n = (s: string) => Number(s.replace('−', '-'))
    return n(m[2]!) > n(m[1]!) ? 'ganho' : n(m[2]!) < n(m[1]!) ? 'perda' : ''
  }
  return ''
}
