import 'server-only'

import type { Payload } from 'payload'

import type { ActingLearner } from '@/features/learning/repository'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { siteDay } from '../days'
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

/**
 * Readiness per area (#161) of one learner with the exam feature, and the mistakes that come back. "Leben in Deutschland"
 * is an area where the learner takes it: with its date set, or once they have done a test of it.
 */
export async function readinessOf(learner: ActingLearner, now: Date): Promise<ReadinessView> {
  const [areas, found] = await Promise.all([areasOf(learner, now), new PayloadReadinessEvidence(learner).mistakes(new Date(now.getTime() - MISTAKE_DAYS * 86_400_000))])
  return { areas, mistakes: frequentMistakes(found) }
}

/** Readiness per area alone. */
export async function areasOf(learner: ActingLearner, now: Date, payload: () => Promise<Payload> = getPayloadClient): Promise<AreaReadiness[]> {
  const [all, lid] = await Promise.all([new PayloadReadinessEvidence(learner, payload).evidence(), new PayloadExamProfiles(learner, payload).findLid()])
  const takesLid = lid.date !== null || all.some(({ area }) => area === 'lid')
  return readiness(all, { areas: readinessAreas.filter((area) => area !== 'lid' || takesLid), today: siteDay(now) })
}
