// Usabilidade (Leandro 17/12): link colado onde o app espera um código do PoB.
// O app não abre páginas da internet; aqui só se reconhece o site para dizer à pessoa o que fazer.
export type LinkGuia = { site: string; tipo: 'mobalytics' | 'pob' | 'outro' }

export function lerLink(texto: string): LinkGuia | undefined {
  const t = texto.trim()
  if (!/^https?:\/\//i.test(t)) return undefined
  let host = ''
  try { host = new URL(t).hostname.toLowerCase().replace(/^www\./, '') } catch { return { site: 'link', tipo: 'outro' } }
  if (host === 'mobalytics.gg' || host.endsWith('.mobalytics.gg')) return { site: 'Mobalytics', tipo: 'mobalytics' }
  // sites que guardam um código do PoB: o código está na página, atrás do botão de copiar
  const pob: Record<string, string> = { 'pobb.in': 'pobb.in', 'pastebin.com': 'Pastebin', 'poe.ninja': 'poe.ninja', 'maxroll.gg': 'Maxroll', 'poe2db.tw': 'poe2db' }
  const achado = Object.keys(pob).find((h) => host === h || host.endsWith('.' + h))
  return achado ? { site: pob[achado]!, tipo: 'pob' } : { site: host, tipo: 'outro' }
}
