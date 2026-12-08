import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { promisify } from 'node:util'

const run = promisify(execFile)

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
