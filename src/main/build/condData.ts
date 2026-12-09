import condicoesData from '@shared/data/condicoes.json'

/** Grafo de condições: o texto do JSON vai ao motor (ele guarda em memória). */
export const COND_TEXT = JSON.stringify(condicoesData)
export const COND_ESTADOS = (condicoesData as unknown as { estados: Record<string, { en: string; pt?: string }> }).estados
