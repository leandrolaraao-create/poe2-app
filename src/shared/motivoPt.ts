// Correção 11: os motivos do PoB para desligar uma skill, em português e com o que fazer.
// Textos de origem: vendor/pob/src/Modules/CalcActiveSkill.lua (disableReason).
const MOTIVOS: Record<string, string> = {
  'This skill requires a Shield': 'esta skill precisa de um escudo equipado',
  'Main Hand weapon is not usable with this skill': 'a arma da mão principal não serve para esta skill (equipe uma arma do tipo que a skill pede, por exemplo um arco para skills de arco)',
  'Weapon Types Need to be Different': 'as duas armas precisam ser de tipos diferentes',
  'Off Hand weapon is not usable with this skill': 'a arma da outra mão não serve para esta skill',
  'No usable weapon equipped': 'nenhuma arma equipada serve para esta skill (equipe uma do tipo que a skill pede)',
  'Skills of this type are disabled': 'skills deste tipo estão desligadas por algum efeito da build',
  'This skill is supported by more than one trigger': 'a skill recebe mais de um suporte de gatilho'
}
export function motivoPt(m?: string | null): string {
  if (!m) return ''
  return MOTIVOS[m] ?? `${m} (texto do PoB)`
}
