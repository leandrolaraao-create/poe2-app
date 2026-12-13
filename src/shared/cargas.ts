// E1 (13/12/2026): skill que exige cargas para ser usada (Spell Totem exige 3 cargas de poder ou vigor; dado do jogo).
// O PoB não confere a exigência. Enquanto a camada de regras (E3) não existe: as funções automáticas travam o nó que
// tira a exigência quando a build já o tem (o solver largava o Ancestral Bond), e a tela avisa quando não tem.
export interface ExigeCargas {
  skills: { group: number; skill: string; cargas: number }[] | Record<string, never>
  /** nós pegos que tiram a exigência */
  nos: number[] | Record<string, never>
  /** nós da árvore que tirariam a exigência (não pegos) */
  candidatos: { id: number; name: string }[] | Record<string, never>
}
const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])

/** nós a travar e o aviso (sem aviso quando nenhuma skill exige cargas ou a build já tira a exigência) */
export function travaCargas(e: ExigeCargas | undefined): { lock: number[]; aviso?: string } {
  const skills = arr(e?.skills)
  if (!skills.length) return { lock: [] }
  const nos = arr(e?.nos)
  if (nos.length) return { lock: nos }
  const s = skills[0]!
  const cand = arr(e?.candidatos).map((c) => c.name)
  return {
    lock: [],
    aviso: `${s.skill} exige ${s.cargas} cargas de poder ou vigor para ser usada, e o PoB não confere isso. ` +
      `A build precisa de uma fonte dessas cargas${cand.length ? ` ou de ${[...new Set(cand)].join(', ')}` : ''}.`
  }
}
