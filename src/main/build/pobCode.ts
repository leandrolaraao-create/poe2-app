import { inflateSync, deflateSync } from 'node:zlib'

export class PobCodeError extends Error {}

/**
 * Código de exportação do PoB -> XML da build.
 * Formato (o mesmo do PoB, ImportTab.lua): XML comprimido com zlib e codificado em base64 "url-safe" (- e _ no lugar de + e /).
 * Também aceita o XML colado direto.
 */
export function decodePobCode(input: string): string {
  const text = input.trim()
  if (text.startsWith('<')) return checkXml(text)
  if (/^https?:\/\//i.test(text)) {
    throw new PobCodeError('isso é um link; cole o código de exportação do PoB (Import/Export Build > Generate)')
  }
  const b64 = text.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/')
  if (!/^[A-Za-z0-9+/]+=*$/.test(b64)) throw new PobCodeError('o texto não é um código de build do PoB')
  let xml: string
  try {
    xml = inflateSync(Buffer.from(b64, 'base64')).toString('utf8')
  } catch {
    throw new PobCodeError('o código não abriu (cortado ou não é do PoB)')
  }
  return checkXml(xml)
}

/** confere que o XML é do Path of Building do PoE2 (`oque` = o que a pessoa abriu, para a mensagem) */
export function checkXml(xml: string, oque: 'o código' | 'o arquivo' = 'o código'): string {
  if (!/<PathOfBuilding2?[\s>]/.test(xml)) {
    throw new PobCodeError(oque + ' não é de uma build do Path of Building')
  }
  if (!/<PathOfBuilding2[\s>]/.test(xml)) {
    throw new PobCodeError('esta build é do Path of Building do PoE1; o app usa o do PoE2')
  }
  return xml
}

/** Usado nos testes e, depois, para exportar a build de volta ao PoB. */
export function encodePobCode(xml: string): string {
  return deflateSync(Buffer.from(xml, 'utf8')).toString('base64').replace(/\+/g, '-').replace(/\//g, '_')
}
