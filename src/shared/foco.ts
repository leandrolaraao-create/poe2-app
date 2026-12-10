// Foco da nota (pedido do Leandro 10/12/2026: "queimadura, veneno, maldição... não deixe nenhum de fora"). Tudo o que o
// PoB-PoE2 calcula à parte (tirado do código do PoB: CalcOffence/CalcPerform/Calcs). A parte "dano" da nota das funções
// automáticas usa a saída escolhida em vez do total combinado. Saída que não existe na build = "sem dado".
// Calcinar (Scorch), Fragilizar (Brittle) e Exaurir (Sap) ficaram de fora: o PoB zera essas chances
// (CalcOffence: output.ScorchChance/BrittleChance/SappedChance = 0) e nenhum mod, gema ou nó do PoE2 aplica.
export interface Foco { id: string; nome: string; grupo: 'dano' | 'efeito'; nota?: string }
export const FOCOS: Foco[] = [
  { id: 'CombinedDPS', nome: 'Total combinado (golpe + dano ao longo do tempo + ailments)', grupo: 'dano', nota: 'padrão' },
  { id: 'TotalDPS', nome: 'Golpe (dano por segundo dos golpes)', grupo: 'dano' },
  { id: 'PhysicalHitAverage', nome: 'Golpe: média por golpe, físico', grupo: 'dano' },
  { id: 'LightningHitAverage', nome: 'Golpe: média por golpe, raio', grupo: 'dano' },
  { id: 'ColdHitAverage', nome: 'Golpe: média por golpe, frio', grupo: 'dano' },
  { id: 'FireHitAverage', nome: 'Golpe: média por golpe, fogo', grupo: 'dano' },
  { id: 'ChaosHitAverage', nome: 'Golpe: média por golpe, caos', grupo: 'dano' },
  { id: 'TotalDot', nome: 'Dano ao longo do tempo da própria habilidade', grupo: 'dano' },
  { id: 'PhysicalDot', nome: 'Dano ao longo do tempo da habilidade, físico', grupo: 'dano' },
  { id: 'LightningDot', nome: 'Dano ao longo do tempo da habilidade, raio', grupo: 'dano' },
  { id: 'ColdDot', nome: 'Dano ao longo do tempo da habilidade, frio', grupo: 'dano' },
  { id: 'FireDot', nome: 'Dano ao longo do tempo da habilidade, fogo', grupo: 'dano' },
  { id: 'ChaosDot', nome: 'Dano ao longo do tempo da habilidade, caos', grupo: 'dano' },
  { id: 'Bleed', nome: 'Sangramento (Bleed)', grupo: 'dano' },
  { id: 'Poison', nome: 'Veneno (Poison)', grupo: 'dano' },
  { id: 'Ignite', nome: 'Queimadura (Ignite)', grupo: 'dano' },
  { id: 'ImpaleDPS', nome: 'Empalamento (Impale)', grupo: 'dano' },
  { id: 'CausticGroundDPS', nome: 'Chão cáustico (Caustic Ground)', grupo: 'dano' },
  { id: 'BurningGroundDPS', nome: 'Chão em chamas (Burning Ground)', grupo: 'dano' },
  { id: 'CorruptingBloodDPS', nome: 'Sangue corrompido (Corrupting Blood)', grupo: 'dano' },
  { id: 'DecayDPS', nome: 'Decaimento (Decay)', grupo: 'dano' },
  { id: 'MirageDPS', nome: 'Miragens (Mirage)', grupo: 'dano' },
  { id: 'TotalDotDPS', nome: 'Total de dano ao longo do tempo (com o limite do jogo)', grupo: 'dano' },
  { id: 'CullingDPS', nome: 'Abate (Culling)', grupo: 'dano' },
  { id: 'FullDPS', nome: 'Soma das habilidades marcadas (Full DPS)', grupo: 'dano' },
  { id: 'CurseEffectMod', nome: 'Maldição: efeito da maldição', grupo: 'efeito', nota: 'a habilidade X precisa ser a maldição' },
  { id: 'EnemyCurseLimit', nome: 'Maldição: quantas maldições cabem no alvo', grupo: 'efeito' },
  { id: 'CurseDelay', nome: 'Maldição: tempo até pegar (menor é melhor)', grupo: 'efeito', nota: 'a habilidade X precisa ser a maldição' },
  { id: 'ShockChance', nome: 'Choque (Shock): chance', grupo: 'efeito' },
  { id: 'ShockEffectMod', nome: 'Choque (Shock): efeito', grupo: 'efeito' },
  { id: 'ChillEffectMod', nome: 'Resfriamento (Chill): efeito', grupo: 'efeito' },
  { id: 'FreezeBuildupAvg', nome: 'Congelamento (Freeze): acúmulo por golpe', grupo: 'efeito' },
  { id: 'ElectrocuteBuildupAvg', nome: 'Eletrocussão (Electrocute): acúmulo por golpe', grupo: 'efeito' },
  { id: 'HeavyStunBuildupAvg', nome: 'Atordoamento pesado (Heavy Stun): acúmulo por golpe', grupo: 'efeito' },
  { id: 'PinBuildupAvg', nome: 'Imobilização (Pin): acúmulo por golpe', grupo: 'efeito' },
  { id: 'ArmourBreakPerHit', nome: 'Quebra de armadura por golpe', grupo: 'efeito' }
]
export const focoNome = (id: string | undefined): string => FOCOS.find((f) => f.id === id)?.nome ?? FOCOS[0]!.nome
export const focoOk = (id: unknown): id is string => typeof id === 'string' && FOCOS.some((f) => f.id === id)
/** quanto menor, melhor (tempo até a maldição pegar) */
export const focoMenor = (id: string | undefined): boolean => id === 'CurseDelay'
/** linha "Foco" da tabela antes/depois; só quando o foco não é o total combinado */
export function linhaFoco(id: string | undefined, antes: number | undefined, depois: number | undefined, fmt: (v: number) => string, pctTxt: (p: number) => string):
  { label: string; antes: string; depois: string; muda?: string; bom?: boolean } | undefined {
  if (!id || id === 'CombinedDPS') return undefined
  const a = typeof antes === 'number' ? antes : undefined, d = typeof depois === 'number' ? depois : undefined
  const p = a !== undefined && d !== undefined && a > 0 ? ((d - a) / a) * 100 : undefined
  const bom = p === undefined ? undefined : focoMenor(id) ? p < 0 : p > 0
  return { label: `Foco: ${focoNome(id)}`, antes: a === undefined ? 'sem dado' : fmt(a), depois: d === undefined ? 'sem dado' : fmt(d), muda: p === undefined ? undefined : pctTxt(p), bom }
}
