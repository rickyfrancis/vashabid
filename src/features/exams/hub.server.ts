import 'server-only'

import type { ActingLearner } from '@/features/learning/repository'
import { siteDay, type Day } from '@/features/exam-area/days'
import { PayloadExamProfiles } from '@/features/exam-area/profile-repository'
import type { ExamKey } from './registry'

export interface HubExam {
  key: ExamKey
  /** The day of the learner's exam or test, while it is still to come. */
  next: Day | null
}

/** What the hub says of each of these exams (#215): its date from the learner's profile, nothing of the others. */
export async function hubExams(learner: ActingLearner, granted: readonly ExamKey[], now: Date): Promise<HubExam[]> {
  const profiles = new PayloadExamProfiles(learner)
  const dates: Record<ExamKey, () => Promise<Day | null | undefined>> = {
    'dtz-b1': async () => (await profiles.find())?.examDate,
    lid: async () => (await profiles.findLid()).date,
  }
  const today = siteDay(now)
  return Promise.all(
    granted.map(async (key) => {
      const date = await dates[key]()
      return { key, next: date && date >= today ? date : null }
    }),
  )
}
