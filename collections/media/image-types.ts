/** The image types Vashabid accepts. No SVG: it can carry scripts. */
export const imageTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] as const
export type ImageType = (typeof imageTypes)[number]

const startsWith = (bytes: Buffer, signature: string, offset = 0) =>
  bytes.toString('latin1', offset, offset + signature.length) === signature

/** The image type a file's first bytes say it is, whatever its name or declared type; null for anything else. */
export function imageTypeOf(bytes: Buffer): ImageType | null {
  if (startsWith(bytes, '\xff\xd8\xff')) return 'image/jpeg'
  if (startsWith(bytes, '\x89PNG\r\n\x1a\n')) return 'image/png'
  if (startsWith(bytes, 'RIFF') && startsWith(bytes, 'WEBP', 8)) return 'image/webp'
  if (startsWith(bytes, 'ftypavif', 4) || startsWith(bytes, 'ftypavis', 4)) return 'image/avif'
  return null
}
