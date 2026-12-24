import { NOTA_DEFESAS, type NotaDefesa } from '@shared/ipc'
import { focoOk } from '@shared/foco'
// E2: padrão até a decisão do Leandro (cartão de 13/12)
const NOTA_DEFESA_PADRAO: NotaDefesa = 'golpes'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { RESIST_PENALTIES, type AppSettings, type PanelRect } from '@shared/ipc'
import { ENEMY_TYPES } from '@shared/engine'
import { REF } from '@shared/cambio'
import { OBJETIVOS } from '@shared/nota'
import { hotKeyProblem, isHotKey, type HotKey } from '@shared/hotkeys'
import { DEFAULT_RANK_ORDER, sanitizeOrder, sanitizeSlotOrders } from '@shared/rankCriteria'

export const DEFAULT_SETTINGS: AppSettings = {
  gameTerms: 'en',
  copyKeys: { ctrlC: true, ctrlAltC: true },
  sealSeconds: 2,
  markersStay: true,
  markerSeconds: 10,
  clearAlsoList: false,
  rankOrder: [...DEFAULT_RANK_ORDER],
  rankOrderBySlot: {},
  gameWindowTitle: 'Path of Exile 2',
  panelKey: { code: 'F8', ctrl: false, alt: false, shift: false },
  clearKey: { code: 'F12', ctrl: false, alt: false, shift: false },
  editKey: { code: 'F8', ctrl: false, alt: false, shift: true },
  refreshKey: { code: 'F9', ctrl: false, alt: false, shift: false },
  equipKey: { code: 'F9', ctrl: false, alt: false, shift: true },
  bauKey: { code: 'F7', ctrl: false, alt: false, shift: false },
  notaObjetivo: 'equilibrio',
  notaPesoDano: 50,
  notaFoco: 'CombinedDPS',
  notaDefesa: NOTA_DEFESA_PADRAO,
  pobBuildFile: '',
  trackedSkills: [],
  resistPenalty: null,
  enemyType: null,
  conditionsAuto: false,
  conditionsHonest: true,
  comoNoJogo: false,
  danoNoAlvo: true,
  potencial: true,
  buildInteira: true,
  inimigoAndando: false,
  rajada: 0,
  liga: '',
  cambioLigado: true,
  tradeMinPct: 80,
  tradeAoCopiar: false,
  tradeNoOverlay: false,
  vendaMinValor: 1,
  vendaMinMoeda: 'exalted',
  panelRect: { x: 76, y: 12, w: 22, h: 76 }
}

/** Configurações do usuário num JSON local (pasta de dados do app). */
export class Settings {
  private value: AppSettings

  constructor(private readonly file: string) {
    this.value = structuredClone(DEFAULT_SETTINGS)
    if (existsSync(file)) {
      try {
        this.value = sanitize({ ...DEFAULT_SETTINGS, ...JSON.parse(readFileSync(file, 'utf8')) })
      } catch {
        // arquivo corrompido: volta ao padrão
      }
    }
  }

  get(): AppSettings {
    return structuredClone(this.value)
  }

  set(next: AppSettings): AppSettings {
    this.value = sanitize(next)
    mkdirSync(dirname(this.file), { recursive: true })
    writeFileSync(this.file, JSON.stringify(this.value, null, 2))
    return this.get()
  }
}

/** Atalho válido e sem conflito com os anteriores; inválido volta ao padrão, conflito fica desligado. */
function hotkey(v: unknown, fallback: HotKey | null, before: (HotKey | null)[]): HotKey | null {
  if (v === null) return null
  const k = isHotKey(v) ? { code: v.code, ctrl: v.ctrl, alt: v.alt, shift: v.shift } : fallback
  if (!k) return null
  return hotKeyProblem(k, before) ? null : k
}

const clamp = (v: unknown, lo: number, hi: number, def: number): number => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : def
}

/** A janela fica sempre dentro da tela do jogo, com tamanho mínimo legível. */
export function sanitizeRect(r: Partial<PanelRect> | undefined): PanelRect {
  const d = DEFAULT_SETTINGS.panelRect
  const w = clamp(r?.w, 10, 60, d.w)
  const h = clamp(r?.h, 15, 95, d.h)
  return { x: clamp(r?.x, 0, 100 - w, Math.min(d.x, 100 - w)), y: clamp(r?.y, 0, 100 - h, Math.min(d.y, 100 - h)), w, h }
}

function keys(s: AppSettings): Pick<AppSettings, 'panelKey' | 'clearKey' | 'editKey' | 'refreshKey' | 'equipKey' | 'bauKey'> {
  // a mesma tecla não pode fazer duas coisas: a que repetir uma anterior fica desligada
  const panelKey = hotkey(s.panelKey, DEFAULT_SETTINGS.panelKey, [])
  const clearKey = hotkey(s.clearKey, DEFAULT_SETTINGS.clearKey, [panelKey])
  const editKey = hotkey(s.editKey, DEFAULT_SETTINGS.editKey, [panelKey, clearKey])
  const refreshKey = hotkey(s.refreshKey, DEFAULT_SETTINGS.refreshKey, [panelKey, clearKey, editKey])
  const equipKey = hotkey(s.equipKey, DEFAULT_SETTINGS.equipKey, [panelKey, clearKey, editKey, refreshKey])
  const bauKey = hotkey(s.bauKey, DEFAULT_SETTINGS.bauKey, [panelKey, clearKey, editKey, refreshKey, equipKey])
  return { panelKey, clearKey, editKey, refreshKey, equipKey, bauKey }
}

export function sanitize(s: AppSettings): AppSettings {
  const secs = Number(s.sealSeconds)
  return {
    gameTerms: s.gameTerms === 'pt' ? 'pt' : 'en',
    copyKeys: { ctrlC: !!s.copyKeys?.ctrlC, ctrlAltC: !!s.copyKeys?.ctrlAltC },
    sealSeconds: Number.isFinite(secs) ? Math.min(10, Math.max(1, secs)) : DEFAULT_SETTINGS.sealSeconds,
    markersStay: typeof s.markersStay === 'boolean' ? s.markersStay : DEFAULT_SETTINGS.markersStay,
    rankOrder: sanitizeOrder(s.rankOrder),
    rankOrderBySlot: sanitizeSlotOrders(s.rankOrderBySlot),
    clearAlsoList: typeof s.clearAlsoList === 'boolean' ? s.clearAlsoList : DEFAULT_SETTINGS.clearAlsoList,
    markerSeconds: Number.isFinite(Number(s.markerSeconds)) ? Math.min(300, Math.max(2, Math.round(Number(s.markerSeconds)))) : DEFAULT_SETTINGS.markerSeconds,
    gameWindowTitle: typeof s.gameWindowTitle === 'string' && s.gameWindowTitle.trim() ? s.gameWindowTitle.trim() : DEFAULT_SETTINGS.gameWindowTitle,
    ...keys(s),
    resistPenalty: RESIST_PENALTIES.some((p) => p.value === s.resistPenalty) ? s.resistPenalty : null,
    enemyType: ENEMY_TYPES.includes(s.enemyType as never) ? s.enemyType : null,
    conditionsAuto: s.conditionsAuto === true,
    conditionsHonest: s.conditionsHonest !== false,
    comoNoJogo: s.comoNoJogo === true,
    danoNoAlvo: s.danoNoAlvo !== false,
    potencial: s.potencial !== false,
    buildInteira: s.buildInteira !== false,
    inimigoAndando: s.inimigoAndando === true,
    rajada: typeof s.rajada === 'number' && s.rajada >= 1 ? Math.floor(s.rajada) : 0,
    liga: typeof s.liga === 'string' ? s.liga.trim().slice(0, 80) : '',
    cambioLigado: s.cambioLigado !== false,
    tradeAoCopiar: s.tradeAoCopiar === true,
    tradeNoOverlay: s.tradeNoOverlay === true,
    vendaMinValor: Number(s.vendaMinValor) > 0 && Number.isFinite(Number(s.vendaMinValor)) ? Math.min(100000, Number(s.vendaMinValor)) : DEFAULT_SETTINGS.vendaMinValor,
    vendaMinMoeda: s.vendaMinMoeda in REF ? s.vendaMinMoeda : DEFAULT_SETTINGS.vendaMinMoeda,
    tradeMinPct: Number.isFinite(Number(s.tradeMinPct)) ? Math.min(100, Math.max(0, Math.round(Number(s.tradeMinPct)))) : 80,
    notaObjetivo: OBJETIVOS.some((o) => o.id === s.notaObjetivo) ? s.notaObjetivo : 'equilibrio',
    notaPesoDano: Number.isFinite(Number(s.notaPesoDano)) ? Math.min(100, Math.max(0, Math.round(Number(s.notaPesoDano)))) : 50,
    notaFoco: focoOk(s.notaFoco) ? s.notaFoco : 'CombinedDPS',
    notaDefesa: NOTA_DEFESAS.some((d) => d.id === s.notaDefesa) ? s.notaDefesa : NOTA_DEFESA_PADRAO,
    panelRect: sanitizeRect(s.panelRect),
    pobBuildFile: typeof s.pobBuildFile === 'string' && /\.xml$/i.test(s.pobBuildFile.trim()) ? s.pobBuildFile.trim() : '',
    trackedSkills: Array.isArray(s.trackedSkills) ? [...new Set(s.trackedSkills.filter((n): n is string => typeof n === 'string' && n.trim() !== '').map((n) => n.trim()))].slice(0, 8) : []
  }
}
