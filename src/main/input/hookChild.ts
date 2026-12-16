// Processo separado só para a escuta do teclado e do mouse (uiohook). Nada é enviado ao jogo.
// Por quê: quando o Windows tira a escuta de um processo (ex.: PC sem memória livre, travadas), religá-la no mesmo
// processo não funcionou (log da 0.1.29: "0 eventos em 5 s" depois de religar). Num processo novo ela volta do zero:
// o app fecha este processo e abre outro.
import { uIOhook, type UiohookKeyboardEvent, type UiohookMouseEvent } from 'uiohook-napi'
import { constants as osConst, setPriority } from 'node:os'

type Port = { postMessage(m: unknown): void }
const port = (process as unknown as { parentPort?: Port }).parentPort
const send = (m: unknown) => port?.postMessage(m)

// correção 7: a escuta tem prioridade alta; com a CPU cheia, uma escuta atrasada segura o mouse no Windows
try { setPriority(0, osConst.priority.PRIORITY_HIGH) } catch { /* sem permissão: segue na normal */ }

let n = 0
uIOhook.on('input', () => { n++ })
const key = (t: string) => (e: UiohookKeyboardEvent) =>
  send({ t, e: { keycode: e.keycode, ctrlKey: e.ctrlKey, altKey: e.altKey, shiftKey: e.shiftKey, metaKey: e.metaKey } })
uIOhook.on('keydown', key('keydown'))
uIOhook.on('keyup', key('keyup'))
uIOhook.on('mousedown', (e: UiohookMouseEvent) => send({ t: 'mousedown', e: { button: e.button } }))
// movimento do mouse e o resto: só a contagem, 4 vezes por segundo (prova de que a escuta está viva)
setInterval(() => { if (n > 0) { send({ t: 'input', n }); n = 0 } }, 250)
try {
  uIOhook.start()
  send({ t: 'ready' })
} catch (err) {
  send({ t: 'error', message: (err as Error).message })
}
