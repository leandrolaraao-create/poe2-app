// Solver HiGHS (MIT, WebAssembly, pacote npm "highs") numa thread separada: o solve dele trava a thread em que roda,
// e a janela do app não pode travar. Uma thread por cálculo do solver; parada no fim.
import { Worker } from 'node:worker_threads'
import { PASSOU, type SolveOut } from '@shared/treeSolver'

const CODE = `
const { parentPort, workerData } = require('node:worker_threads')
const carregar = require(workerData.path)
let inst
parentPort.on('message', async (m) => {
  try {
    inst = inst || (await carregar())
    const r = inst.solve(m.lp, m.opts)
    const cols = {}
    for (const k of Object.keys(r.Columns || {})) cols[k] = r.Columns[k].Primal
    parentPort.postMessage({ id: m.id, status: r.Status, cols })
  } catch (e) {
    inst = undefined
    parentPort.postMessage({ id: m.id, error: String((e && e.message) || e) })
  }
})
`

/** caminho do pacote; no app instalado ele fica fora do app.asar (asarUnpack), porque a thread lê o .wasm do disco */
function highsPath(): string {
  return require.resolve('highs').replace(/app\.asar([\\/])/, 'app.asar.unpacked$1')
}

export class HighsWorker {
  private w?: Worker
  private seq = 0
  private pend = new Map<number, { ok: (r: SolveOut) => void; fail: (e: Error) => void }>()
  /** codigo: o da thread (só os testes trocam, para simular uma conta que nunca termina) */
  constructor(private readonly codigo = CODE) {}

  private start(): Worker {
    if (this.w) return this.w
    const w = new Worker(this.codigo, { eval: true, workerData: { path: highsPath() } })
    w.on('message', (m: { id: number; status?: string; cols?: Record<string, number>; error?: string }) => {
      const p = this.pend.get(m.id)
      if (!p) return
      this.pend.delete(m.id)
      if (m.error) p.fail(new Error(`HiGHS: ${m.error}`))
      else p.ok({ status: m.status ?? 'sem dado', cols: m.cols ?? {} })
    })
    const falha = (e: Error) => {
      if (this.w !== w && this.w !== undefined) return // já é outra thread
      for (const p of this.pend.values()) p.fail(e)
      this.pend.clear()
      this.w = undefined
    }
    w.on('error', falha)
    w.on('exit', (c) => falha(new Error(`a thread do solver parou (${c})`)))
    this.w = w
    return w
  }

  /**
   * O limite de tempo do HiGHS (time_limit) nem sempre é respeitado: em modelos grandes (árvore inteira de nível 80)
   * ele pode ficar preso numa fase que não confere o relógio. Por isso há um relógio aqui fora também: passou do
   * limite + folga, a thread é parada e a chamada termina com erro "passou do tempo" (quem chamou fica com o que já tinha).
   */
  solve(lp: string, timeLimit = 30, folga = HighsWorker.FOLGA): Promise<SolveOut> {
    const id = ++this.seq
    const w = this.start()
    return new Promise((ok, fail) => {
      const timer = setTimeout(() => {
        if (!this.pend.has(id)) return
        this.pend.delete(id)
        fail(new Error(`${PASSOU} (${timeLimit + folga} s)`))
        this.stop()
      }, (timeLimit + folga) * 1000)
      this.pend.set(id, { ok: (r) => { clearTimeout(timer); ok(r) }, fail: (e) => { clearTimeout(timer); fail(e) } })
      w.postMessage({ id, lp, opts: { time_limit: timeLimit } })
    })
  }

  /** segundos além do limite do HiGHS antes de parar a thread */
  static FOLGA = 10

  /** para a thread (cancelar ou passou do tempo); as chamadas pendentes terminam com erro */
  stop(): void {
    const w = this.w
    this.w = undefined
    for (const p of this.pend.values()) p.fail(new Error('o solver foi parado'))
    this.pend.clear()
    void w?.terminate()
  }
}
