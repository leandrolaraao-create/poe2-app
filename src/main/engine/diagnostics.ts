import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { promisify } from 'node:util'

const run = promisify(execFile)

/** Memória privada (MB) de um processo. Só Windows; fora dele undefined. */
export async function processPrivateMB(pid: number | undefined): Promise<number | undefined> {
  if (!pid || process.platform !== 'win32') return undefined
  try {
    const { stdout } = await run('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${pid}).PrivateMemorySize64`], { windowsHide: true })
    const n = Number(stdout.trim())
    return Number.isFinite(n) ? n / 1024 / 1024 : undefined
  } catch {
    return undefined
  }
}

export interface ProcMetric { type: string; memory: { workingSetSize: number; privateBytes?: number } }

/** Memória do Electron por tipo de processo, em MB (os números do Electron vêm em KB). */
export function electronMemory(metrics: ProcMetric[]): { workingSetMB: number; privateMB?: number; byType: Record<string, number> } {
  const hasPrivate = metrics.length > 0 && metrics.every((m) => m.memory.privateBytes !== undefined)
  const byType: Record<string, number> = {}
  let ws = 0
  let priv = 0
  for (const m of metrics) {
    ws += m.memory.workingSetSize
    priv += m.memory.privateBytes ?? 0
    const v = (hasPrivate ? m.memory.privateBytes! : m.memory.workingSetSize) / 1024
    byType[m.type] = (byType[m.type] ?? 0) + v
  }
  return { workingSetMB: ws / 1024, privateMB: hasPrivate ? priv / 1024 : undefined, byType }
}

/** Memória (MB) de um processo. Windows: PowerShell; Linux: /proc. Sem dado -> undefined. */
export async function processMemoryMB(pid: number | undefined): Promise<number | undefined> {
  if (!pid) return undefined
  try {
    if (process.platform === 'win32') {
      const { stdout } = await run('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${pid}).WorkingSet64`], { windowsHide: true })
      const n = Number(stdout.trim())
      return Number.isFinite(n) ? n / 1024 / 1024 : undefined
    }
    const m = readFileSync(`/proc/${pid}/status`, 'utf8').match(/VmRSS:\s+(\d+)/)
    return m ? Number(m[1]) / 1024 : undefined
  } catch {
    return undefined
  }
}
