import 'server-only'

import { cache } from 'react'
import type { Payload } from 'payload'

import { hasExam } from '@/features/account-features/features'
import type { SessionUser } from '@/features/auth/types'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { lidServiceFor } from './lid/service'
import { listeningServiceFor } from './listening/service'
import { mockServiceFor } from './mock/service'
import { readingServiceFor } from './reading/service'
import { Rehearsal } from './rehearsal'

/**
 * Hands in everything of the learner whose time ran out while nobody looked: tasks of *Lesen* and *Hören*, the sections
 * of mock exams and tests "Leben in Deutschland", each at its deadline with the answers kept until then. Safe to repeat
 * and safe twice at once. With a `rehearsal`, nothing is stored (#221).
 */
export async function handInOverdue(user: SessionUser, now: Date, { payload = getPayloadClient, rehearsal }: { payload?: () => Promise<Payload>; rehearsal?: Rehearsal } = {}): Promise<void> {
  await Promise.all([
    ...(hasExam(user, 'dtz-b1')
      ? [
          readingServiceFor(user, payload, rehearsal).items.handInOverdue(now),
          listeningServiceFor(user, payload, undefined, rehearsal).items.handInOverdue(now),
          mockServiceFor(user, { payload, rehearsal }).handInOverdue(now),
        ]
      : []),
    ...(hasExam(user, 'lid') ? [lidServiceFor(user, payload, rehearsal).handInOverdue(now)] : []),
  ])
}

/** The overdue hand-ins worked out but not stored: what a page that may be fetched ahead reads the learner's work with. */
export async function rehearseOverdue(user: SessionUser, now: Date, payload: () => Promise<Payload> = getPayloadClient): Promise<Rehearsal> {
  const rehearsal = new Rehearsal()
  await handInOverdue(user, now, { payload, rehearsal })
  return rehearsal
}

/** `rehearseOverdue` of this request's learner, once per request: for the pages. */
export const overdueAsShown = cache((user: SessionUser): Promise<Rehearsal> => rehearseOverdue(user, new Date()))
