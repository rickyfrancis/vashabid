import 'server-only'

import { hasFeature } from '@/features/account-features/features'
import { getSession } from '@/features/auth/session.server'
import type { SessionUser } from '@/features/auth/types'
import { kindOf } from '@/lib/error-kind'
import { plainNotFound } from '@/lib/private-hosts'
import { oncePerProcess, SlidingWindowRateLimiter } from '@/lib/rate-limit'
import { writingServiceFor } from '../service'
import type { PhotoRefusal } from '../types'
import { MAX_PHOTO_BYTES } from './photo'

/** Per account and hour: far more than anybody photographs, as each photo is decoded and made smaller here. */
export const MAX_PHOTOS_PER_HOUR = 30
const HOUR_MS = 60 * 60_000
const photosSent = oncePerProcess('letter-photos-per-hour', () => new SlidingWindowRateLimiter({ limit: MAX_PHOTOS_PER_HOUR, windowMs: HOUR_MS }))

/** The accounts whose photo is being kept, one at a time: it limits the files, rows and work a script can cause. */
const sending = oncePerProcess('letter-photos-on-their-way', () => new Set<number>())

const PRIVATE = { 'Cache-Control': 'private, no-store' }

/**
 * `still-sending`: another photo of this account is on its way; `incomplete`: not all of it arrived, or more than was
 * said; `failed`: something broke here.
 */
type Refusal = 'failed' | 'incomplete' | 'still-sending' | 'too-many' | PhotoRefusal
const statusOf: Partial<Record<Refusal, number>> = {
  busy: 503,
  closed: 409,
  failed: 500,
  full: 409,
  heic: 415,
  'not-a-photo': 415,
  'still-sending': 429,
  'too-large': 413,
  'too-many': 429,
  'too-many-pixels': 413,
}
const refuse = (reason: Refusal, status = statusOf[reason] ?? 400) => Response.json({ kind: 'refused', reason }, { headers: PRIVATE, status })

/** The signed-in learner, if the exam area is theirs. */
async function writer(): Promise<null | SessionUser> {
  const session = await getSession()
  return session && hasFeature(session.user, 'exam') ? session.user : null
}

/**
 * The body, read as it arrives and no further than the size the address says (review 1): with a length or without one,
 * as a chunked request has none. Null when it is more or less than that, or the connection broke.
 */
async function bodyOf(request: Request, size: number): Promise<Buffer | null> {
  if (!request.body) return null
  const reader = request.body.getReader()
  const parts: Uint8Array[] = []
  let read = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      read += value.byteLength
      if (read > size) {
        await reader.cancel()
        return null
      }
      parts.push(value)
    }
  } catch {
    return null
  }
  return read === size ? Buffer.concat(parts) : null
}

/**
 * Takes a photo of a page of a letter written by hand (#157): the body is the photo and nothing else, the rest is in the
 * address. Not a server action, which takes 1 MB.
 */
export async function receivePhoto(request: Request): Promise<Response> {
  const user = await writer()
  if (!user) return plainNotFound()
  // A form on another site can't send this type, and its scripts may not without our leave.
  if (request.headers.get('content-type') !== 'application/octet-stream') return refuse('invalid', 415)

  const facts = new URL(request.url).searchParams
  const size = Number(facts.get('size'))
  if (size > MAX_PHOTO_BYTES || Number(request.headers.get('content-length')) > MAX_PHOTO_BYTES) return refuse('too-large')
  const letter = facts.get('letter')
  if (!letter || !/^[1-9]\d{0,8}$/.test(letter) || !Number.isInteger(size) || size <= 0) return refuse('invalid')
  const id = Number(user.id)
  if (sending.has(id)) return refuse('still-sending')
  const counted = photosSent.consume(String(id))
  if (!counted.allowed) return refuse('too-many')
  sending.add(id)
  try {
    // A connection can break: half a photo is none.
    const bytes = await bodyOf(request, size)
    if (!bytes) return refuse('incomplete')
    const result = await writingServiceFor(user).addPhoto({ bytes, letter: Number(letter), take: facts.get('take') })
    if (result.kind === 'refused') {
      // The server was too busy for it: no photo of the hour (fix 2).
      if (result.reason === 'busy' && counted.place !== undefined) photosSent.giveBack(String(id), counted.place)
      return refuse(result.reason)
    }
    return Response.json(result, { headers: PRIVATE, status: 201 })
  } catch (error) {
    // By its kind alone: a database's message names the file and the take (review 1).
    console.error(`A photo of a letter could not be kept (${kindOf(error)}).`)
    return refuse('failed')
  } finally {
    sending.delete(id)
  }
}

/** A photo, only for its learner, until the letter is handed in and at most 7 days. */
export async function answerPhoto(id: string): Promise<Response> {
  const user = await writer()
  if (!user || !/^[1-9]\d{0,8}$/.test(id)) return plainNotFound()
  let bytes: Buffer | null
  try {
    bytes = await writingServiceFor(user).photo(Number(id))
  } catch (error) {
    // By its kind alone: a file system's message holds the path of the file (review 1).
    console.error(`A photo of a letter could not be read (${kindOf(error)}).`)
    return new Response(null, { headers: PRIVATE, status: 500 })
  }
  if (!bytes) return plainNotFound()
  return new Response(new Uint8Array(bytes), {
    headers: { ...PRIVATE, 'Content-Disposition': `inline; filename="letter-photo-${id}.jpg"`, 'Content-Type': 'image/jpeg' },
  })
}
