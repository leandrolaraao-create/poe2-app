// "Tecla segurada = uma ação" (regra de segurança do plano).
// Recebe os eventos de teclado (só escuta; o app nunca envia tecla ao jogo) e dispara uma vez por aperto:
// a repetição automática do teclado é ignorada até a tecla ser solta.

export interface Combo {
  keycode: number
  ctrl: boolean
  alt: boolean
  shift: boolean
}

export interface KeyEventLike {
  keycode: number
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
}

export class KeyGate {
  private held = new Set<number>()

  constructor(private combos: Combo[]) {}

  setCombos(combos: Combo[]): void {
    this.combos = combos
  }

  /** true só no primeiro keydown de um aperto que bate com algum atalho. */
  down(e: KeyEventLike): boolean {
    if (this.held.has(e.keycode)) return false
    this.held.add(e.keycode)
    return this.combos.some((c) => c.keycode === e.keycode && c.ctrl === e.ctrlKey && c.alt === e.altKey && c.shift === e.shiftKey)
  }

  /** a tecla bate com algum atalho? (sem mexer no estado de tecla segurada) */
  matches(e: KeyEventLike): boolean {
    return this.combos.some((c) => c.keycode === e.keycode && c.ctrl === e.ctrlKey && c.alt === e.altKey && c.shift === e.shiftKey)
  }

  up(e: { keycode: number }): void {
    this.held.delete(e.keycode)
  }

  /** O jogo perdeu o foco: esquece teclas presas (o keyup pode ter ido para outra janela). */
  reset(): void {
    this.held.clear()
  }
}
