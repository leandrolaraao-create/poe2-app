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
    expect(await captureItem(clip, 'antigo', { sleep: noSleep })).toMatch(/^Classe do Item/)
  })
  it('texto que não é item é ignorado', async () => {
    const clip = { readText: () => 'uma senha qualquer' }
    expect(await captureItem(clip, 'antigo', { sleep: noSleep })).toBeUndefined()
  })
  it('o mesmo item copiado de novo também vale', async () => {
    const t = 'Classe do Item: Luvas\n...'
    expect(await captureItem({ readText: () => t }, t, { sleep: noSleep, timeoutMs: 40 })).toBe(t)
  })
})
