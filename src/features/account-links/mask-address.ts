/**
 * An address with enough to recognise one's own by, and no more: the first character and the domain (#170). A name of one
 * or two characters is hidden whole, as its first one would be all or half of it.
 */
export function maskAddress(address: string): string {
  const at = address.lastIndexOf('@')
  if (at === -1) return '•••'
  const name = [...address.slice(0, at)]
  return `${name.length > 2 ? name[0] : ''}•••${address.slice(at)}`
}
