// Escuta do teclado/mouse num processo filho (hookChild.ts). Mesma cara do uIOhook para o GameInput.
// stop() fecha o processo; start() abre um novo. Assim "religar" cria uma escuta nova de verdade.
import { utilityProcess, type UtilityProcess } from 'electron'
import { join } from 'node:path'

type Listener = (e: any) => void // eslint-disable-line @typescript-eslint/no-explicit-any

export interface HookLike {
  on(event: 'keydown' | 'keyup' | 'mousedown' | 'input', cb: Listener): void
  start(): void
  stop(): void
}

export class ChildHook implements HookLike {
  private child?: UtilityProcess
  private listeners = new Map<string, Listener[]>()
  constructor(private readonly log?: (m: string) => void) {}

  on(event: string, cb: Listener): void {
    const l = this.listeners.get(event) ?? []
    l.push(cb)
    this.listeners.set(event, l)
  }

  private emit(event: string, e: unknown): void {
    for (const cb of this.listeners.get(event) ?? []) cb(e)
  }

  /** se o processo separado não conseguir ligar, a escuta roda neste processo (como antes da 0.1.30) */
  private local?: { start(): void; stop(): void }
  private async useLocal(why: string): Promise<void> {
    if (this.local) return
    this.log?.(`escuta no processo separado falhou (${why}); usando a escuta no próprio app`)
    const { uIOhook } = await import('uiohook-napi')
    for (const ev of ['keydown', 'keyup', 'mousedown', 'input'] as const) uIOhook.on(ev as 'keydown', (e: unknown) => this.emit(ev, e))
    this.local = uIOhook
    uIOhook.start()
  }

  start(): void {
    if (this.local) { try { this.local.start() } catch (err) { this.log?.(`ERRO escuta: ${(err as Error).message}`) } return }
    let ready = false
    let child: UtilityProcess
    try {
      child = utilityProcess.fork(join(__dirname, 'hookChild.js'), [], { serviceName: 'PoE2 App escuta', stdio: 'ignore' })
    } catch (err) { void this.useLocal((err as Error).message); return }
    this.child = child
    child.on('message', (m: { t: string; e?: unknown; n?: number; message?: string }) => {
      if (this.child !== child) return
      if (m.t === 'input') { for (let i = 0; i < (m.n ?? 1); i++) this.emit('input', {}) }
      else if (m.t === 'error') { this.log?.(`ERRO escuta (processo): ${m.message}`); if (!ready) { this.stop(); void this.useLocal(m.message ?? 'erro') } }
      else if (m.t === 'ready') ready = true
      else this.emit(m.t, m.e)
    })
    child.on('exit', (code) => {
      if (this.child !== child) return
      this.child = undefined
      this.log?.(`processo da escuta saiu (código ${code})`)
      if (!ready) void this.useLocal(`saiu antes de ligar, código ${code}`)
    })
  }

  stop(): void {
    if (this.local) { this.local.stop(); return }
    const c = this.child
    this.child = undefined
    c?.kill()
  }
}
