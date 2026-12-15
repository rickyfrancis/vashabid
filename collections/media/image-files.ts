import path from 'node:path'

/** The image types Vashabid accepts, with their file extensions. No SVG: it can carry scripts. */
const extensions = {
  'image/avif': ['avif'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
} as const

export type ImageType = keyof typeof extensions
export const imageTypes = Object.keys(extensions) as ImageType[]

/** The largest image file accepted: 5 MB. */
export const maxImageBytes = 5 * 1024 * 1024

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

/** The file's name with an extension of its type: *page.html* holding a PNG becomes *page.png*. */
export function imageFileName(name: string, type: ImageType): string {
  const accepted: readonly string[] = extensions[type]
  const { ext, name: base } = path.parse(name)
  return accepted.includes(ext.slice(1).toLowerCase()) ? name : `${base}.${accepted[0]}`
}
