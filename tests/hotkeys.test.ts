import { describe, expect, it } from 'vitest'
import { CODE_TO_UIOHOOK, hotKeyLabel, hotKeyProblem } from '../src/shared/hotkeys'

const k = (code: string, ctrl = false, alt = false, shift = false) => ({ code, ctrl, alt, shift })

describe('teclas gravadas pelo usuário', () => {
  it('mapa bate com os códigos do uiohook usados antes (C=46, F8=66, F12=88)', () => {
    expect([CODE_TO_UIOHOOK.KeyC, CODE_TO_UIOHOOK.F8, CODE_TO_UIOHOOK.F12]).toEqual([46, 66, 88])
  })
  it('recusa as teclas de copiar do jogo e repetidas', () => {
    expect(hotKeyProblem(k('KeyC', true), [])).toMatch(/copiar/)
    expect(hotKeyProblem(k('KeyC', true, true), [])).toMatch(/copiar/)
    expect(hotKeyProblem(k('F8'), [k('F8')])).toMatch(/outro atalho/)
    expect(hotKeyProblem(k('F8', false, false, true), [k('F8')])).toBeUndefined()
  })
  it('nome legível', () => {
    expect(hotKeyLabel(k('KeyQ', true, false, true))).toBe('Ctrl+Shift+Q')
    expect(hotKeyLabel(null)).toBe('desligada')
  })
})
