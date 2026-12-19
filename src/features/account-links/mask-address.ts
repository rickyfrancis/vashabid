/** An address with enough to recognise one's own by, and no more: the first character and the domain (#170). */
export function maskAddress(address: string): string {
  const at = address.lastIndexOf('@')
  if (at === -1) return '•••'
  return `${[...address.slice(0, at)][0] ?? ''}•••${address.slice(at)}`
}
