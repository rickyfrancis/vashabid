import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

import { z } from 'zod'

import { planKinds } from './plan'
import type { ShownPlan } from './today-service'

/** A key of its own, made from the site's secret. */
const keyFrom = (secret: string) => createHash('sha256').update(`vashabid day plan\n${secret}`).digest()

const signature = (secret: string, text: string) => createHmac('sha256', keyFrom(secret)).update(text).digest()

const kinds = z.array(z.enum(planKinds))
const basis = z.custom<ShownPlan['basis']>((value) => typeof value === 'object' && value !== null)
const sealed = z.object({ learner: z.string(), plan: z.object({ basis, before: z.object({ basis, shown: kinds }).nullable(), day: z.string(), shown: kinds }) })

/**
 * The plan as Today showed it, for the page to send back once it is on screen (#221). The browser holds it, can read it,
 * but can't change it, and it is good for its learner only. It needs no end: a plan of an earlier day is not stored.
 */
export function signPlan(plan: ShownPlan, learner: number | string, secret: string): string {
  const text = Buffer.from(JSON.stringify({ learner: String(learner), plan })).toString('base64url')
  return `${text}.${signature(secret, text).toString('base64url')}`
}

/** The plan of a seal this site made for this learner; otherwise null. */
export function readPlan(token: string, secret: string, learner: number | string): null | ShownPlan {
  const [text, signed, ...rest] = token.split('.')
  if (!text || !signed || rest.length > 0) return null
  const expected = signature(secret, text)
  const given = Buffer.from(signed, 'base64url')
  if (given.length !== expected.length || !timingSafeEqual(given, expected) || given.toString('base64url') !== signed) return null
  // Signed here, so it is JSON; an older build's may have another shape.
  const read = sealed.safeParse(JSON.parse(Buffer.from(text, 'base64url').toString('utf8')))
  return read.success && read.data.learner === String(learner) ? read.data.plan : null
}
