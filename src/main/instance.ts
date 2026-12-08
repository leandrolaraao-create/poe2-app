// Cópia única que não prende o usuário: se uma cópia antiga travar (ou morrer sem soltar a trava),
// a nova percebe pelo "sinal de vida" e encerra a antiga, em vez de ficar esperando para sempre.
// Também encerra um motor (luajit) que sobrou de uma cópia que caiu. Antes de matar qualquer processo,
// confere pelo nome que ele é mesmo do app (um número de processo pode ter sido reaproveitado pelo Windows).
import { execFile } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

export interface Alive {
  pid: number
  enginePid?: number
  at: number
}

/** sinal de vida mais velho que isto = a cópia travou ou morreu */
export const STALE_MS = 10_000

export function readAlive(file: string): Alive | undefined {
  try {
    const a = JSON.parse(readFileSync(file, 'utf8'))
    return typeof a?.pid === 'number' && typeof a?.at === 'number' ? a : undefined
  } catch { return undefined }
}

export function writeAlive(file: string, a: Alive): void {
  try { writeFileSync(file, JSON.stringify(a)) } catch { /* sem disco: segue */ }
}

export function isStale(a: Alive | undefined, now = Date.now()): boolean {
  return !a || now - a.at > STALE_MS
}

/** Nome do executável de um processo (Windows: tasklist). undefined = não existe ou não deu para saber. */
export function processName(pid: number): Promise<string | undefined> {
  if (process.platform !== 'win32') return Promise.resolve(undefined)
  return new Promise((resolve) => {
    execFile('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { windowsHide: true }, (err, out) => {
      if (err) return resolve(undefined)
      const m = /^"([^"]+)","(\d+)"/m.exec(out)
      resolve(m && Number(m[2]) === pid ? m[1] : undefined)
    })
  })
}

/** Encerra o processo (e os filhos) só se o nome bater. Devolve true se encerrou. */
export async function killIfNamed(pid: number | undefined, names: RegExp, log: (m: string) => void): Promise<boolean> {
  if (!pid || pid === process.pid) return false
  const name = await processName(pid)
  if (!name || !names.test(name)) return false
  return new Promise((resolve) => {
    execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, (err) => {
      log(err ? `não consegui encerrar ${name} (${pid}): ${err.message}` : `encerrei ${name} (${pid}) que tinha sobrado`)
      resolve(!err)
    })
  })
}

export const APP_EXE = /^PoE2 App\.exe$/i
export const ENGINE_EXE = /^luajit\.exe$/i

/**
 * O jogo está rodando como administrador? Um programa comum não consegue ler o caminho do executável de um processo
 * de administrador: Get-Process devolve o caminho vazio. 'nenhum' = jogo não achado; undefined = não deu para saber.
 */
export function gameElevation(): Promise<'elevado' | 'normal' | 'nenhum' | undefined> {
  return new Promise((done) => {
    if (process.platform !== 'win32') return done(undefined)
    const cmd = "$p = Get-Process | Where-Object { $_.ProcessName -like 'PathOfExile*' } | Select-Object -First 1; if (-not $p) { 'nenhum' } elseif ($p.Path) { 'normal' } else { 'elevado' }"
    execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', cmd], { windowsHide: true, timeout: 10_000 }, (err, out) => {
      const v = String(out ?? '').trim()
      done(err ? undefined : v === 'elevado' || v === 'normal' || v === 'nenhum' ? v : undefined)
    })
  })
}
