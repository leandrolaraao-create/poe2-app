import { describe, expect, it, vi } from 'vitest'

// Teclado e área de transferência falsos: o teste aperta as teclas como a pessoa e o jogo copia o item.
const handlers: Record<string, ((e: unknown) => void)[]> = {}
let clip = ''
const hookState = { starts: 0, stops: 0, stopThrows: false }
vi.mock('uiohook-napi', () => ({
  uIOhook: {
    on: (ev: string, cb: (e: unknown) => void) => { (handlers[ev] ??= []).push(cb) },
    start: () => { hookState.starts++ }, stop: () => { hookState.stops++; if (hookState.stopThrows) throw new Error('An unknown hook error occurred.') }
  }
}))
vi.mock('electron', () => ({
  clipboard: { readText: () => clip },
  screen: { getCursorScreenPoint: () => ({ x: 10, y: 20 }) }
}))

const { startGameInput, combosFor } = await import('../src/main/input/GameInput')
const { panelCombos } = await import('../src/main/input/panelKey')

const CTRL = 29, ALT = 56, SHIFT = 42, C = 46, F8 = 66, F12 = 88
const ev = (keycode: number, mods: { ctrl?: boolean; alt?: boolean; shift?: boolean } = {}) =>
  ({ keycode, ctrlKey: !!mods.ctrl, altKey: !!mods.alt, shiftKey: !!mods.shift })
const fire = (type: string, e: unknown) => handlers[type]!.forEach((h) => h(e))
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe('tecla de copiar com os atalhos do app ligados', () => {
  it('Ctrl+C e Ctrl+Alt+C continuam avaliando depois de usar F8, F12 e Shift+F8', async () => {
    let focus = true
    const got: string[] = []
    const pressed: string[] = []
    const logged: string[] = []
    const input = await startGameInput(
      { gameHasFocus: () => focus, onItemText: (t) => got.push(t), log: (m) => logged.push(m) },
      combosFor({ ctrlC: true, ctrlAltC: true }),
      [
        { name: 'painel', combos: panelCombos({ code: 'F8', ctrl: false, alt: false, shift: false }), onPress: () => pressed.push('painel') },
        { name: 'limpar', combos: panelCombos({ code: 'F12', ctrl: false, alt: false, shift: false }), onPress: () => pressed.push('limpar') },
        { name: 'ajuste', combos: panelCombos({ code: 'F8', ctrl: false, alt: false, shift: true }), onPress: () => pressed.push('ajuste') }
      ]
    )
    // atalhos do app
    fire('keydown', ev(F8)); fire('keyup', ev(F8))
    fire('keydown', ev(SHIFT, { shift: true })); fire('keydown', ev(F8, { shift: true })); fire('keyup', ev(F8, { shift: true })); fire('keyup', ev(SHIFT))
    fire('keydown', ev(F12)); fire('keyup', ev(F12))
    expect(pressed).toEqual(['painel', 'ajuste', 'limpar'])

    // Ctrl+C: o jogo copia o item depois do aperto
    const copy = async (text: string, alt = false) => {
      fire('keydown', ev(CTRL, { ctrl: true }))
      if (alt) fire('keydown', ev(ALT, { ctrl: true, alt: true }))
      fire('keydown', ev(C, { ctrl: true, alt }))
      clip = text
      await wait(80)
      fire('keyup', ev(C)); if (alt) fire('keyup', ev(ALT)); fire('keyup', ev(CTRL))
    }
    await copy('Item Class: Helmets\nA')
    await copy('Item Class: Helmets\nB', true)
    expect(got).toEqual(['Item Class: Helmets\nA', 'Item Class: Helmets\nB'])
    expect(input.lastCopyKey()?.outcome).toBe('item lido')

    // jogo sem foco: ignorado e contado no diagnóstico
    focus = false
    fire('keydown', ev(C, { ctrl: true })); fire('keyup', ev(C))
    expect(input.lastCopyKey()).toMatchObject({ outcome: 'jogo sem foco', ignoredNoFocus: 1 })
    expect(logged).toContain('tecla Ctrl+C: item lido')
    expect(logged).toContain('atalho: painel')
    expect(logged).toContain('tecla Ctrl+C: jogo sem foco')
    expect(input.keysSeen().total).toBeGreaterThan(input.keysSeen().withGameFocus)
  })
})

describe('escuta do teclado tirada pelo Windows', () => {
  it('stop com "unknown hook error" não derruba o app e restart liga de novo', async () => {
    const logged: string[] = []
    const input = await startGameInput({ gameHasFocus: () => true, onItemText: () => {}, log: (m) => logged.push(m) }, combosFor({ ctrlC: true, ctrlAltC: false }), [])
    const starts = hookState.starts
    hookState.stopThrows = true
    expect(() => input.stop()).not.toThrow()
    vi.useFakeTimers()
    input.restart('teste')
    input.restart('de novo') // segundo pedido durante o religamento é ignorado
    expect(hookState.starts).toBe(starts)
    vi.advanceTimersByTime(500)
    vi.useRealTimers()
    expect(hookState.starts).toBe(starts + 1)
    expect(logged.some((m) => m.includes('já estava desligada pelo Windows'))).toBe(true)
    expect(logged).toContain('escuta do teclado religada (teste)')
    expect(input.idleMs()).toBeLessThan(1000)
    hookState.stopThrows = false
  })
})

describe('0.1.83: teclado parado com o mouse vivo', () => {
  it('movimento do mouse não conta como tecla; tecla zera o tempo sem teclas', async () => {
    const input = await startGameInput({ gameHasFocus: () => true, onItemText: () => {} }, combosFor({ ctrlC: true, ctrlAltC: false }), [])
    await wait(30)
    fire('input', {})
    fire('mousedown', { button: 1 })
    expect(input.idleMs()).toBeLessThan(20)
    expect(input.keyIdleMs()).toBeGreaterThanOrEqual(25)
    fire('keydown', ev(F8)); fire('keyup', ev(F8))
    expect(input.keyIdleMs()).toBeLessThan(20)
  })
})
