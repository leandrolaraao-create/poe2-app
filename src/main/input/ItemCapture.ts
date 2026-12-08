// Depois que o USUÁRIO aperta Ctrl+C (ou Ctrl+Alt+C) com o jogo em foco, o próprio jogo copia o item.
// Aqui só esperamos o texto aparecer na área de transferência e o lemos. O app não simula nenhuma tecla.

export interface ClipboardLike {
  readText(): string | Promise<string>
}

export const ITEM_HEADERS = ['Classe do Item: ', 'Item Class: '] as const

export function looksLikeItem(text: string): boolean {
  return ITEM_HEADERS.some((h) => text.startsWith(h))
}

export interface CaptureOptions {
  /** quanto esperar o jogo escrever na área de transferência */
  timeoutMs?: number
  pollMs?: number
  sleep?: (ms: number) => Promise<void>
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export interface Captured {
  text: string
  /** false = a área de transferência não mudou: pode ser o mesmo item copiado de novo,
   *  ou a tecla apertada sem o mouse num item (o jogo não copia nada). Não dá para saber qual. */
  fresh: boolean
}

/**
 * `before` = conteúdo da área de transferência no instante do aperto.
 * Devolve o texto do item, ou undefined se não veio item.
 */
export async function captureItem(clip: ClipboardLike, before: string, opts: CaptureOptions = {}): Promise<Captured | undefined> {
  const timeout = opts.timeoutMs ?? 400
  const poll = opts.pollMs ?? 20
  const sleep = opts.sleep ?? defaultSleep
  for (let t = 0; t < timeout; t += poll) {
    await sleep(poll)
    const now = await clip.readText()
    if (now !== before) return looksLikeItem(now) ? { text: now, fresh: true } : undefined
  }
  const last = await clip.readText()
  if (last !== before) return looksLikeItem(last) ? { text: last, fresh: true } : undefined
  return looksLikeItem(last) ? { text: last, fresh: false } : undefined
}
