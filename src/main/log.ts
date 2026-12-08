// Registro do app em arquivo (pasta de dados do app/logs/app.log), para entender problemas no PC de quem usa.
// Só eventos do próprio app: nunca o texto dos itens, nunca as teclas digitadas (só os atalhos do app e o que foi feito).
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { dirname } from 'node:path'

export class FileLog {
  constructor(readonly file: string, private readonly maxBytes = 1_000_000) {}

  write(msg: string): void {
    const line = `${new Date().toISOString()} ${msg}\n`
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      // arquivo cheio: o antigo vira app.old.log (fica só um antigo)
      if (existsSync(this.file) && statSync(this.file).size + line.length > this.maxBytes) {
        renameSync(this.file, this.file.replace(/\.log$/, '.old.log'))
      }
      appendFileSync(this.file, line)
    } catch {
      // sem disco/permissão: o app segue sem registro
    }
  }
}

let current: FileLog | undefined

export function initLog(file: string): FileLog {
  current = new FileLog(file)
  return current
}

/** Escreve uma linha no registro (e no console, para quem roda em modo dev). */
export function log(msg: string): void {
  console.log(msg)
  current?.write(msg)
}
