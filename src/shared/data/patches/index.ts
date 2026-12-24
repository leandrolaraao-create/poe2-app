// Fase 14: um arquivo por patch, do mais velho para o mais novo (gerados por scripts/patch/, ver docs/FONTES.md).
import type { PatchDados } from '../../patch'
import p1 from './1.0.0.5.3-1.0.1.2.2.json'

export const PATCHES: PatchDados[] = [p1 as unknown as PatchDados]
