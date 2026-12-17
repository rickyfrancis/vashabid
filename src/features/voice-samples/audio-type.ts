/** The audio types browsers record in, with the extension their files get. */
export const audioExtensions = {
  'audio/mp4': 'mp4',
  'audio/ogg': 'ogg',
  'audio/webm': 'webm',
} as const

export type AudioType = keyof typeof audioExtensions
export const audioTypes = Object.keys(audioExtensions) as AudioType[]

/** AVIF and HEIC images come in the container of MP4. */
const IMAGE_BRAND = /^(?:avi[fs]|mif1|msf1|he[iv][a-z])$/

/** The type a recording's first bytes say it has, whatever the browser declares; null for anything else. */
export function audioTypeOf(bytes: Buffer): AudioType | null {
  const text = (start: number, end: number) => bytes.toString('latin1', start, end)
  // Matroska, which WebM is a kind of, names the kind within its first bytes.
  if (text(0, 4) === '\x1a\x45\xdf\xa3' && text(4, 64).includes('webm')) return 'audio/webm'
  if (text(0, 4) === 'OggS') return 'audio/ogg'
  if (text(4, 8) === 'ftyp' && !IMAGE_BRAND.test(text(8, 12))) return 'audio/mp4'
  return null
}
