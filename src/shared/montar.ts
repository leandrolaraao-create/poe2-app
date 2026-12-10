// Fase 12a: montagem manual da build (tipos compartilhados entre o app e a tela).
export interface ClassInfo { id: number; name: string; /** nome oficial em pt (trade do jogo); ausente = sem fonte */ pt?: string; ascendancies: { id: number; name: string }[] }
export interface ClassList { classes: ClassInfo[]; current: { classId?: number; ascendClassId?: number; level?: number } }
export interface GemInGroup { id?: string; name?: string; level?: number; quality?: number; enabled: boolean; support: boolean; known: boolean }
export interface GemGroup { index: number; label?: string; enabled: boolean; slot?: string; /** grupo que vem de item (não editável aqui) */ source?: string; gems: GemInGroup[] }
export interface GemGroups { groups: GemGroup[]; mainGroup?: number }
export interface GemEdit { id: string; level: number; quality: number }

/** "Pode atribuir habilidades passivas do ponto inicial da Feiticeira" -> "Feiticeira" */
export function classPtFrom(ptLine: string | undefined): string | undefined {
  return ptLine?.match(/ponto inicial d[oa] (.+)$/)?.[1]?.trim()
}
