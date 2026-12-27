import 'server-only'

import type { Payload } from 'payload'

import { hasExam } from '@/features/account-features/features'
import type { ActingLearner } from '@/features/learning/repository'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { siteDay } from '../days'
import type { Rehearsal } from '../rehearsal'
import { PayloadExamProfiles } from '../profile-repository'
import { PayloadReadinessEvidence } from './evidence-repository'
import { frequentMistakes, type FrequentMistakes } from './mistakes'
import { readiness, readinessAreas, type AreaReadiness } from './readiness'

/** How far back frequent mistakes are looked for. */
const MISTAKE_DAYS = 56

export interface ReadinessView {
  areas: AreaReadiness[]
  mistakes: FrequentMistakes
}

/** A learner with what says which exams they may use (#213). */
type ReadinessLearner = ActingLearner & NonNullable<Parameters<typeof hasExam>[0]>

/**
 * Readiness per area (#161) of one learner of the DTZ, and the mistakes that come back. "Leben in Deutschland" is an area
 * for an account that may use it and takes it: with its date set, or once they have done a test of it.
 */
export async function readinessOf(learner: ReadinessLearner, now: Date, rehearsal?: Rehearsal): Promise<ReadinessView> {
  const [areas, found] = await Promise.all([
    areasOf(learner, now, getPayloadClient, rehearsal),
    new PayloadReadinessEvidence(learner, getPayloadClient, 'dtz-b1', rehearsal?.ended()).mistakes(new Date(now.getTime() - MISTAKE_DAYS * 86_400_000)),
  ])
  return { areas, mistakes: frequentMistakes(found) }
}

/** Readiness per area alone. With a `rehearsal`, its hand-ins count as if stored (#221). */
export async function areasOf(learner: ReadinessLearner, now: Date, payload: () => Promise<Payload> = getPayloadClient, rehearsal?: Rehearsal): Promise<AreaReadiness[]> {
  const [all, lid] = await Promise.all([new PayloadReadinessEvidence(learner, payload, 'dtz-b1', rehearsal?.ended()).evidence(), new PayloadExamProfiles(learner, payload).findLid()])
  const takesLid = hasExam(learner, 'lid') && (lid.date !== null || all.some(({ area }) => area === 'lid'))
  return readiness(all, { areas: readinessAreas.filter((area) => area !== 'lid' || takesLid), today: siteDay(now) })
}
