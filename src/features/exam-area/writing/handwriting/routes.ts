import 'server-only'

import { hasFeature } from '@/features/account-features/features'
import { getSession } from '@/features/auth/session.server'
import type { SessionUser } from '@/features/auth/types'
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

/** `still-sending`: another photo of this account is on its way; `incomplete`: not all of it arrived. */
type Refusal = 'incomplete' | 'still-sending' | 'too-many' | PhotoRefusal
const statusOf: Partial<Record<Refusal, number>> = { closed: 409, full: 409, heic: 415, 'not-a-photo': 415, 'still-sending': 429, 'too-large': 413, 'too-many': 429 }
const refuse = (reason: Refusal, status = statusOf[reason] ?? 400) => Response.json({ kind: 'refused', reason }, { headers: PRIVATE, status })

/** The signed-in learner, if the exam area is theirs. */
async function writer(): Promise<null | SessionUser> {
  const session = await getSession()
  return session && hasFeature(session.user, 'exam') ? session.user : null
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
  if (!photosSent.consume(String(id)).allowed) return refuse('too-many')
  sending.add(id)
  try {
    const bytes = await request.arrayBuffer().then((body) => Buffer.from(body), () => null)
    // A connection can break: half a photo is none.
    if (bytes?.length !== size) return refuse('incomplete')
    const result = await writingServiceFor(user).addPhoto({ bytes, letter: Number(letter), take: facts.get('take') })
    if (result.kind === 'refused') return refuse(result.reason)
    return Response.json(result, { headers: PRIVATE, status: 201 })
  } finally {
    sending.delete(id)
  }
}

/** A photo, only for its learner, until the letter is handed in and at most 7 days. */
export async function answerPhoto(id: string): Promise<Response> {
  const user = await writer()
  if (!user || !/^[1-9]\d{0,8}$/.test(id)) return plainNotFound()
  const bytes = await writingServiceFor(user).photo(Number(id))
  if (!bytes) return plainNotFound()
  return new Response(new Uint8Array(bytes), {
    headers: { ...PRIVATE, 'Content-Disposition': `inline; filename="letter-photo-${id}.jpg"`, 'Content-Type': 'image/jpeg' },
  })
}
