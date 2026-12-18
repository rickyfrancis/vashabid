import 'server-only'

import type { ActingLearner } from '@/features/learning/repository'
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
  const evidence = new PayloadReadinessEvidence(learner)
  const [all, found, lid] = await Promise.all([
    evidence.evidence(),
    evidence.mistakes(new Date(now.getTime() - MISTAKE_DAYS * 86_400_000)),
    new PayloadExamProfiles(learner).findLid(),
  ])
  const takesLid = lid.date !== null || all.some(({ area }) => area === 'lid')
  const areas = readinessAreas.filter((area) => area !== 'lid' || takesLid)
  return { areas: readiness(all, { areas, today: siteDay(now) }), mistakes: frequentMistakes(found) }
}
