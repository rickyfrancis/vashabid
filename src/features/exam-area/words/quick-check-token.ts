import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

import { z } from 'zod'

/** How long the questions of a group can be answered. */
export const QUICK_CHECK_TOKEN_LIFE = 60 * 60 * 1000

/** Far longer than any token: the ids of 20 words and two more, and a signature. */
const MAX_TOKEN_LENGTH = 2_000

/**
 * What the server said when it asked a group's questions (#145): for whom, which words were ticked, which of them it
 * asked, and until when. The browser holds it, can read it, but can't change it.
 */
export interface QuickCheckClaim {
  /** The words asked, in the order asked. */
  asked: number[]
  /** Until when, in milliseconds since 1970. */
  expires: number
  /** The learner's id, as text: ids are numbers in Postgres, text elsewhere. */
  learner: string
  /** The ticked words, in ascending order. */
  ticked: number[]
}

const claimSchema = z.object({
  asked: z.array(z.number().int().positive()),
  expires: z.number().int(),
  learner: z.string().min(1),
  ticked: z.array(z.number().int().positive()),
})

/** A key of its own, made from the site's secret: a token is no Payload session and the other way round. */
const keyFrom = (secret: string) => createHash('sha256').update(`vashabid quick check\n${secret}`).digest()

const signature = (secret: string, text: string) => createHmac('sha256', keyFrom(secret)).update(text).digest()

export function signQuickCheck(claim: QuickCheckClaim, secret: string): string {
  const text = Buffer.from(JSON.stringify(claim)).toString('base64url')
  return `${text}.${signature(secret, text).toString('base64url')}`
}

/** The claim of a token this site signed, for this learner, still in time; otherwise null. */
export function readQuickCheck(token: unknown, secret: string, learner: number | string, now: Date): null | QuickCheckClaim {
  if (typeof token !== 'string' || token.length > MAX_TOKEN_LENGTH) return null
  const [text, signed, ...rest] = token.split('.')
  if (!text || !signed || rest.length > 0) return null
  const expected = signature(secret, text)
  const given = Buffer.from(signed, 'base64url')
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(text, 'base64url').toString('utf8'))
  } catch {
    return null
  }
  const claim = claimSchema.safeParse(parsed)
  if (!claim.success || claim.data.learner !== String(learner) || claim.data.expires <= now.getTime()) return null
  return claim.data
}

/**
 * The same numbers between 0 and 1 for the same learner and ticks, known to nobody without the secret: asking again
 * brings the same questions, so nobody can roll until the words they know come up.
 */
export function seededRandom(secret: string, use: string, learner: number | string, ticked: readonly number[]): () => number {
  let state = signature(secret, `${use}\n${learner}\n${[...ticked].sort((one, other) => one - other).join(',')}`).readUInt32LE(0)
  // mulberry32
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296
  }
}
