import { describe, expect, it } from 'vitest'
import { KeyGate } from '../src/main/input/KeyGate'
import { captureItem } from '../src/main/input/ItemCapture'

const C = 46 // código da tecla C no uiohook
const ev = (o: Partial<{ ctrlKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) => ({ keycode: C, ctrlKey: true, altKey: false, shiftKey: false, ...o })

describe('tecla segurada = uma ação', () => {
  it('repetição automática não dispara de novo; soltar e apertar dispara', () => {
    const g = new KeyGate([{ keycode: C, ctrl: true, alt: false, shift: false }])
    expect(g.down(ev())).toBe(true)
    expect(g.down(ev())).toBe(false)
    expect(g.down(ev())).toBe(false)
    g.up({ keycode: C })
    expect(g.down(ev())).toBe(true)
  })
  it('combinação diferente não dispara', () => {
    const g = new KeyGate([{ keycode: C, ctrl: true, alt: true, shift: false }])
    expect(g.down(ev())).toBe(false)
    g.up({ keycode: C })
    expect(g.down(ev({ altKey: true }))).toBe(true)
  })
  it('perder o foco solta tudo', () => {
    const g = new KeyGate([{ keycode: C, ctrl: true, alt: false, shift: false }])
    g.down(ev())
    g.reset()
    expect(g.down(ev())).toBe(true)
  })
})

describe('leitura da área de transferência', () => {
  const noSleep = async () => {}
  it('pega o item quando o jogo escreve', async () => {
    const seq = ['antigo', 'antigo', 'Classe do Item: Anéis\n...']
    let i = 0
    const clip = { readText: () => seq[Math.min(i++, seq.length - 1)]! }
    expect(await captureItem(clip, 'antigo', { sleep: noSleep })).toEqual({ text: seq[2], fresh: true })
  })
  it('texto que não é item é ignorado', async () => {
    const clip = { readText: () => 'uma senha qualquer' }
    expect(await captureItem(clip, 'antigo', { sleep: noSleep })).toBeUndefined()
  })
  it('área de transferência sem mudança volta marcada como não nova', async () => {
    const t = 'Classe do Item: Luvas\n...'
    expect(await captureItem({ readText: () => t }, t, { sleep: noSleep, timeoutMs: 40 })).toEqual({ text: t, fresh: false })
  })
})

import { sanitize, DEFAULT_SETTINGS } from '../src/main/settings/Settings'
import { combosFor } from '../src/main/input/GameInput'

describe('configurações', () => {
  it('valores fora do limite voltam para a faixa', () => {
    expect(sanitize({ ...DEFAULT_SETTINGS, sealSeconds: 99 }).sealSeconds).toBe(10)
    expect(sanitize({ ...DEFAULT_SETTINGS, sealSeconds: Number.NaN }).sealSeconds).toBe(2)
    expect(sanitize({ ...DEFAULT_SETTINGS, gameWindowTitle: '  ' }).gameWindowTitle).toBe('Path of Exile 2')
    expect(DEFAULT_SETTINGS.markersStay).toBe(true)
    expect(DEFAULT_SETTINGS.clearAlsoList).toBe(false)
    expect(sanitize({ ...DEFAULT_SETTINGS, markerSeconds: 1 }).markerSeconds).toBe(2)
    expect(sanitize({ ...DEFAULT_SETTINGS, markerSeconds: 9999 }).markerSeconds).toBe(300)
    expect(sanitize({ ...DEFAULT_SETTINGS, markersStay: 'x' as unknown as boolean }).markersStay).toBe(true)
  })
  it('teclas de copiar escolhidas viram os atalhos escutados', () => {
    expect(combosFor({ ctrlC: false, ctrlAltC: true })).toEqual([{ keycode: 46, ctrl: true, alt: true, shift: false }])
    expect(combosFor({ ctrlC: false, ctrlAltC: false })).toEqual([])
  })
})

import { electronMemory } from '../src/main/engine/diagnostics'
describe('memória do Electron', () => {
  it('soma por tipo e usa a privada quando todos têm', () => {
    const r = electronMemory([
      { type: 'Browser', memory: { workingSetSize: 200 * 1024, privateBytes: 80 * 1024 } },
      { type: 'Tab', memory: { workingSetSize: 300 * 1024, privateBytes: 120 * 1024 } },
      { type: 'Tab', memory: { workingSetSize: 100 * 1024, privateBytes: 30 * 1024 } }
    ])
    expect(r).toEqual({ workingSetMB: 600, privateMB: 230, byType: { Browser: 80, Tab: 150 } })
  })
  it('sem privada (Linux): fica sem dado e o detalhe usa o conjunto de trabalho', () => {
    const r = electronMemory([{ type: 'GPU', memory: { workingSetSize: 50 * 1024 } }])
    expect(r.privateMB).toBeUndefined()
    expect(r.byType).toEqual({ GPU: 50 })
  })
})

describe('teclas da janela de análise e de limpar', () => {
  it('padrão F8 e F12; repetida ou Ctrl+C fica desligada', async () => {
    const { sanitize, DEFAULT_SETTINGS } = await import('../src/main/settings/Settings')
    expect([DEFAULT_SETTINGS.panelKey?.code, DEFAULT_SETTINGS.clearKey?.code]).toEqual(['F8', 'F12'])
    expect(sanitize({ ...DEFAULT_SETTINGS, clearKey: DEFAULT_SETTINGS.panelKey }).clearKey).toBeNull()
    expect(sanitize({ ...DEFAULT_SETTINGS, clearKey: 'X' as never }).clearKey?.code).toBe('F12')
    expect(sanitize({ ...DEFAULT_SETTINGS, panelKey: { code: 'KeyC', ctrl: true, alt: false, shift: false } }).panelKey).toBeNull()
  })
})

describe('posição e tamanho da janela de análise', () => {
  it('fica dentro da tela e com tamanho mínimo', async () => {
    const { sanitizeRect } = await import('../src/main/settings/Settings')
    expect(sanitizeRect({ x: 95, y: 0, w: 30, h: 50 })).toEqual({ x: 70, y: 0, w: 30, h: 50 })
    expect(sanitizeRect({ x: 10, y: 10, w: 2, h: 200 })).toEqual({ x: 10, y: 5, w: 10, h: 95 })
    expect(sanitizeRect(undefined)).toEqual({ x: 76, y: 12, w: 22, h: 76 })
  })
})

describe('tecla e arquivo de atualizar personagem', () => {
  it('padrão F9; arquivo só .xml; tecla repetida fica desligada', async () => {
    const { sanitize, DEFAULT_SETTINGS } = await import('../src/main/settings/Settings')
    const s = sanitize({ ...DEFAULT_SETTINGS })
    expect(s.refreshKey).toEqual({ code: 'F9', ctrl: false, alt: false, shift: false })
    expect(sanitize({ ...DEFAULT_SETTINGS, pobBuildFile: 'C:\\b\\minha.xml' }).pobBuildFile).toBe('C:\\b\\minha.xml')
    expect(sanitize({ ...DEFAULT_SETTINGS, pobBuildFile: 'C:\\b\\virus.exe' }).pobBuildFile).toBe('')
    expect(sanitize({ ...DEFAULT_SETTINGS, refreshKey: DEFAULT_SETTINGS.panelKey }).refreshKey).toBeNull()
  })
})

import { electronAccelerator } from '../src/shared/hotkeys'
describe('atalhos pelo Windows (plano B)', () => {
  it('converte a tecla do app para o atalho do Electron', () => {
    expect(electronAccelerator({ code: 'F8', ctrl: false, alt: false, shift: false })).toBe('F8')
    expect(electronAccelerator({ code: 'KeyD', ctrl: true, alt: false, shift: true })).toBe('Control+Shift+D')
    expect(electronAccelerator({ code: 'Numpad5', ctrl: false, alt: true, shift: false })).toBe('Alt+num5')
    expect(electronAccelerator(null)).toBeUndefined()
  })
})
