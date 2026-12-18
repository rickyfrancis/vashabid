import sharp from 'sharp'

import { oncePerProcess } from '@/lib/rate-limit/once-per-process'
import { MAX_PHOTO_BYTES } from './limits'
import { OneAtATime } from './one-at-a-time'

export { MAX_PHOTO_BYTES, MAX_PHOTOS, PHOTO_DAYS, PHOTO_MS } from './limits'

/** The longest side the AI reads in full (Claude's high resolution): handwriting needs every pixel it can get. */
const LONG_EDGE = 2_576
/**
 * Phones take photos as JPEG, up to about 50 megapixels. PNG and WebP come from screenshots and other apps; libvips can't
 * read them smaller as it decodes, so they cost more memory per pixel (review 1).
 */
const MAX_PIXELS = { jpeg: 50_000_000, png: 25_000_000, webp: 25_000_000 } as const
/** Decoding a photo takes up to a few hundred megabytes: one at a time in this process, the next waits this long at most. */
const WAIT_MS = 15_000
/** How long one decode may take: then sharp stops it, and the turn is freed in any case (fix 2). */
const DECODE_SECONDS = 30
const decoding = oncePerProcess('letter-photos-decoding', () => new OneAtATime(WAIT_MS, DECODE_SECONDS * 1000))

/**
 * `heic`: an iPhone's own format, which can't be read here; the page says how to send another. `busy`: another photo is
 * being prepared; try again.
 */
export type PhotoRefusal = 'busy' | 'heic' | 'not-a-photo' | 'too-large' | 'too-many-pixels'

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
  const prepared = await decoding.run(() => decode(bytes))
  return prepared === 'busy' ? { kind: 'refused', reason: 'busy' } : prepared
}

async function decode(bytes: Buffer): Promise<{ bytes: Buffer; kind: 'photo' } | { kind: 'refused'; reason: PhotoRefusal }> {
  try {
    // The header only: its format and size, before any pixel is decoded.
    const { format, height = 0, width = 0 } = await sharp(bytes).metadata()
    if (format !== 'jpeg' && format !== 'png' && format !== 'webp') return { kind: 'refused', reason: 'not-a-photo' }
    const limit = MAX_PIXELS[format]
    if (width * height > limit) return { kind: 'refused', reason: 'too-many-pixels' }
    const kept = await sharp(bytes, { failOn: 'error', limitInputPixels: limit })
      .timeout({ seconds: DECODE_SECONDS })
      .rotate()
      .resize({ fit: 'inside', height: LONG_EDGE, width: LONG_EDGE, withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ mozjpeg: true, quality: 88 })
      .toBuffer()
    return { bytes: kept, kind: 'photo' }
  } catch (error) {
    // Too slow: "try again" (fix 2). Else not an image, or a broken one.
    if (error instanceof Error && error.message.includes('timeout')) return { kind: 'refused', reason: 'busy' }
    return { kind: 'refused', reason: 'not-a-photo' }
  }
}
