import sharp from 'sharp'

/** How many photos a letter may have: the pages of a letter of about 80 words, and one more. */
export const MAX_PHOTOS = 3
/** As a phone sends it. Next.js cuts a body above 10 MB. */
export const MAX_PHOTO_BYTES = 10_000_000
/** How long a photo is kept at most, if the letter is not handed in before. */
export const PHOTO_DAYS = 7
export const PHOTO_MS = PHOTO_DAYS * 24 * 60 * 60 * 1000

/** The longest side the AI reads in full (Claude's high resolution): handwriting needs every pixel it can get. */
const LONG_EDGE = 2_576
/** Phones take up to about 50 megapixels; anything larger is no photo of a page. */
const MAX_PIXELS = 120_000_000

/** `heic`: an iPhone's own format, which can't be read here; the page says how to send another. */
export type PhotoRefusal = 'heic' | 'not-a-photo' | 'too-large'

const HEIC_BRANDS = ['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1']

/** Whether the bytes begin as a HEIC file does: a box `ftyp` with one of its brands. */
const isHeic = (bytes: Buffer) => bytes.toString('latin1', 4, 8) === 'ftyp' && HEIC_BRANDS.includes(bytes.toString('latin1', 8, 12))

/**
 * A photo as it is kept, before anything else is done with it: turned upright, no larger than the AI reads, plain JPEG
 * without what the camera wrote into it (the place, the time, the phone). Whatever was sent is decoded and written anew,
 * so nothing but the picture is kept.
 */
export async function preparePhoto(bytes: Buffer): Promise<{ bytes: Buffer; kind: 'photo' } | { kind: 'refused'; reason: PhotoRefusal }> {
  if (bytes.length > MAX_PHOTO_BYTES) return { kind: 'refused', reason: 'too-large' }
  if (isHeic(bytes)) return { kind: 'refused', reason: 'heic' }
  try {
    const image = sharp(bytes, { failOn: 'error', limitInputPixels: MAX_PIXELS })
    const { format } = await image.metadata()
    if (format !== 'jpeg' && format !== 'png' && format !== 'webp') return { kind: 'refused', reason: 'not-a-photo' }
    const kept = await image
      .rotate()
      .resize({ fit: 'inside', height: LONG_EDGE, width: LONG_EDGE, withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ mozjpeg: true, quality: 88 })
      .toBuffer()
    return { bytes: kept, kind: 'photo' }
  } catch {
    // Not an image, a broken one, or one with more pixels than any phone takes.
    return { kind: 'refused', reason: 'not-a-photo' }
  }
}
