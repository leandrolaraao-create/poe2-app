import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'
import { constants as osConst, setPriority } from 'node:os'
import type { EngineCommands } from '@shared/engine'

export interface EnginePaths {
  /** executável do LuaJIT */
  luajit: string
  /** pasta src/ do Path of Building (vira o diretório de trabalho do motor) */
  pobSrc: string
  /** engine/bridge.lua */
  bridge: string
  /** LUA_CPATH extra (ex.: onde está lua-utf8.so/.dll) */
  luaCPath?: string
}

interface Pending {
  resolve: (v: unknown) => void
  reject: (e: Error) => void
  timer: NodeJS.Timeout
}

export class EngineError extends Error {}

/**
 * Um processo LuaJIT com o PoB. Um pedido por linha (JSON), respostas casadas por id.
 * Se o processo morrer, todos os pedidos pendentes falham e quem usa decide reiniciar.
 */
/** primeira linha do erro do motor, sem o "arquivo.lua:123:" da frente */
export const fraseDoErro = (msg: string): string => (msg.split('\n')[0] ?? msg).replace(/^.*?\.lua"?\]?:\d+: /, '') || 'erro sem mensagem'

export class EngineProcess {
  private child?: ChildProcessWithoutNullStreams
  private nextId = 1
  private pending = new Map<number, Pending>()
  private readyPromise?: Promise<{ pobVersion?: string; bootSeconds?: number }>
  private stderrTail: string[] = []

  /** 0.1.80: chave "Como no painel do jogo" (estágios no máximo); todo motor novo nasce com ela */
  static comoNoJogo = false
  /** 0.1.85: chave "Dano no alvo" (soma as partes da skill que acertam o mesmo alvo); padrão ligado */
  static danoNoAlvo = true
  /** 0.1.91 (P1): chave "Potencial" (liga as caixas de estado que a build pode sustentar); o app liga pela configuração (padrão ligado), os testes nascem sem */
  static potencial = false
  /** 0.1.91 (P2): chave "Build inteira" (soma as skills de dano que não dividem o seu tempo com a principal) */
  static buildInteira = false
  /** para onde vai o erro completo do motor (o log do app) */
  static log?: (m: string) => void
  /** 0.1.91 (P7): inimigo andando (fora do padrão) */
  static inimigoAndando = false
  /** 0.1.91 (P4 regra 3): lançamentos por rajada (0 = máximo da gema) */
  static rajada = 0
  /** PoB 0.28: recompensas de missão de build antiga (o PoB 0.26 ligava pela Configuração) viram nós da árvore ou linhas na conta; o app liga, os testes nascem sem (app = PoB sozinho) */
  static missoes = false
  /** 0.1.91 (P0b parte 3): arquivo com os únicos do complemento guardados pela pessoa (Ctrl+C real) */
  static unicosComplemento = ''
  /** grafo de condições (texto do condicoes.json): todo motor já nasce com ele, porque parte das caixas do Potencial e do
   *  dano no alvo sai daí. Sem isso o motor principal (que carrega o grafo ao conferir um item) e os motores separados
   *  davam números diferentes para a mesma build. O app liga; os testes nascem sem. */
  static grafoCondicoes = ''

  constructor(private readonly paths: EnginePaths, private readonly timeoutMs = 30000) {}

  start(): Promise<{ pobVersion?: string; bootSeconds?: number }> {
    if (this.readyPromise) return this.readyPromise
    const env = { ...process.env }
    if (this.paths.luaCPath) env['LUA_CPATH'] = `${this.paths.luaCPath};;`
    env['POE2_COMO_JOGO'] = EngineProcess.comoNoJogo ? '1' : '0'
    env['POE2_DANO_ALVO'] = EngineProcess.danoNoAlvo ? '1' : '0'
    env['POE2_POTENCIAL'] = EngineProcess.potencial ? '1' : '0'
    env['POE2_BUILD_INTEIRA'] = EngineProcess.buildInteira ? '1' : '0'
    env['POE2_INIMIGO_ANDANDO'] = EngineProcess.inimigoAndando ? '1' : '0'
    env['POE2_RAJADA'] = String(EngineProcess.rajada || 0)
    env['POE2_MISSOES'] = EngineProcess.missoes ? '1' : '0'
    if (EngineProcess.unicosComplemento) env['POE2_UNICOS_COMPLEMENTO'] = EngineProcess.unicosComplemento
    const child = spawn(this.paths.luajit, [this.paths.bridge], { cwd: this.paths.pobSrc, env, windowsHide: true })
    this.child = child
    // correção 7: as contas rodam com prioridade baixa, para o Windows não deixar o mouse e a escuta do teclado sem CPU
    if (child.pid) try { setPriority(child.pid, osConst.priority.PRIORITY_BELOW_NORMAL) } catch { /* sem permissão: segue na normal */ }
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk: string) => {
      for (const line of chunk.split('\n')) if (line.trim()) this.stderrTail.push(line)
      if (this.stderrTail.length > 50) this.stderrTail.splice(0, this.stderrTail.length - 50)
    })
    this.readyPromise = new Promise((resolve, reject) => {
      const bootTimer = setTimeout(() => reject(new EngineError('o motor não respondeu ao iniciar')), this.timeoutMs)
      this.pending.set(0, {
        resolve: (v) => { clearTimeout(bootTimer); resolve(v as { pobVersion?: string }) },
        reject: (e) => { clearTimeout(bootTimer); reject(e) },
        timer: bootTimer
      })
    })
    const rl = createInterface({ input: child.stdout })
    rl.on('line', (line) => this.onLine(line))
    // fica na fila do motor e é lido antes de qualquer pedido
    if (EngineProcess.grafoCondicoes) {
      const id = this.nextId++
      const timer = setTimeout(() => this.pending.delete(id), this.timeoutMs)
      this.pending.set(id, { resolve: () => {}, reject: (e) => EngineProcess.log?.(`grafo de condições não carregou: ${e.message}`), timer })
      child.stdin.write(JSON.stringify({ id, cmd: 'grafo_condicoes', params: { data: EngineProcess.grafoCondicoes } }) + '\n')
    }
    child.on('error', (err) => this.failAll(new EngineError(`não foi possível iniciar o motor: ${err.message}`)))
    child.on('exit', (code) => {
      this.failAll(new EngineError(`o motor parou (código ${code}). ${this.stderrTail.slice(-5).join(' | ')}`))
      this.child = undefined
      this.readyPromise = undefined
    })
    return this.readyPromise
  }

  private onLine(line: string): void {
    let msg: { id?: number; ok?: boolean; result?: unknown; error?: string }
    try {
      msg = JSON.parse(line)
    } catch {
      this.stderrTail.push(`linha inválida do motor: ${line.slice(0, 200)}`)
      return
    }
    if (typeof msg.id !== 'number') return
    const p = this.pending.get(msg.id)
    if (!p) return
    this.pending.delete(msg.id)
    clearTimeout(p.timer)
    if (msg.ok) p.resolve(msg.result)
    else {
      // a tela recebe só a frase; o caminho do arquivo e a pilha do Lua ficam no log
      const cru = msg.error ?? 'erro sem mensagem'
      if (cru.includes('.lua:')) EngineProcess.log?.(`ERRO do motor: ${cru.split('\n').slice(0, 12).map((x) => x.trim()).join(' | ')}`)
      p.reject(new EngineError(fraseDoErro(cru)))
    }
  }

  private failAll(err: Error): void {
    for (const [, p] of this.pending) {
      clearTimeout(p.timer)
      p.reject(err)
    }
    this.pending.clear()
  }

  async request<K extends keyof EngineCommands>(
    cmd: K,
    params: EngineCommands[K]['params'] = {} as EngineCommands[K]['params']
  ): Promise<EngineCommands[K]['result']> {
    await this.start()
    const child = this.child
    if (!child) throw new EngineError('motor parado')
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new EngineError(`o motor demorou mais de ${this.timeoutMs} ms em "${cmd}"`))
      }, this.timeoutMs)
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer })
      child.stdin.write(JSON.stringify({ id, cmd, params }) + '\n')
    })
  }

  /** id do processo do motor (para medir a memória no diagnóstico) */
  get pid(): number | undefined {
    return this.child?.pid
  }

  get running(): boolean {
    return this.child !== undefined
  }

  get lastStderr(): string[] {
    return [...this.stderrTail]
  }

  async stop(): Promise<void> {
    const child = this.child
    if (!child) return
    await new Promise<void>((resolve) => {
      const t = setTimeout(() => { child.kill(); resolve() }, 2000)
      child.once('exit', () => { clearTimeout(t); resolve() })
      child.stdin.write(JSON.stringify({ id: this.nextId++, cmd: 'quit' }) + '\n')
    })
  }
}
