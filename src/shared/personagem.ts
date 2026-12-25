/** "Druid Oracle"; sem ascensão o PoB devolve "None", que não é nome de nada: fica só a classe. */
export function ascensaoDe(a?: string): string | undefined {
  return a && a !== 'None' ? a : undefined
}
export function classeTxt(s?: { className?: string; ascendancy?: string }): string {
  return [s?.className, ascensaoDe(s?.ascendancy)].filter(Boolean).join(' ')
}
