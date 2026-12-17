import 'server-only'

import { after } from 'next/server'

import { getSession } from '@/features/auth/session.server'
import { getLearningSetup } from '@/features/learning-options/learning-setup.server'
import { DEFAULT_DAILY_NEW_WORD_LIMIT } from '@/features/learning-options/options'
import type { LearnerState, LearningEngine } from '@/features/learning/engine'
import { grammarPathEngineFor } from '@/features/learning/grammar-path.server'
import { actingUser, learningEngineFor } from '@/features/learning/learner-state.server'
import type { ActingLearner } from '@/features/learning/repository'
import type { LearnerContext } from '@/features/learning/types'
import { PayloadShadowedSentences } from '@/features/shadowing/repository'
import { CachedSentenceIndex, PayloadProgressSnapshots, PayloadReviewDays, PayloadSentenceIndex } from './repository'
import { ProgressService } from './service'
import { SnapshotKeeper, type PendingSnapshot } from './snapshot-keeper'

/**
 * The example and reading sentences, shared by every request of the process
 * for 5 minutes, like the grammar index: an editor's change shows in the
 * comprehensible count within that time.
 */
const sentenceIndex = new CachedSentenceIndex(new PayloadSentenceIndex(), 5 * 60_000)

/**
 * The signed-in learner's progress view service with their learner context;
 * null for a visitor.
 */
export async function progressForSession(): Promise<{
  learner: Extract<LearnerContext, { kind: 'learner' }>
  service: ProgressService
} | null> {
  const [session, setup] = await Promise.all([getSession(), getLearningSetup()])
  if (!session) return null

  const user = actingUser(session)
  return {
    learner: {
      dailyNewWordLimit: session.profile?.dailyNewWordLimit ?? DEFAULT_DAILY_NEW_WORD_LIMIT,
      id: user.id,
      kind: 'learner',
      options: setup.options,
    },
    service: new ProgressService({
      engine: learningEngineFor(user),
      grammar: grammarPathEngineFor(user),
      reviewDays: new PayloadReviewDays(user),
      sentences: sentenceIndex,
      shadowedDays: new PayloadShadowedSentences(user),
      snapshots: new PayloadProgressSnapshots(user),
    }),
  }
}

/**
 * Begins the learner's progress snapshot of the day for a page that loads
 * their state anyway (a word page, the review page): call before reading the
 * state, then hand the state to the returned function, which keeps the
 * snapshot after the response is sent so it costs the page nothing. No
 * scheduler exists, so the history is written lazily: a day without a load
 * has no row. If another request kept the day's snapshot in between, the
 * deferred write reads the state again (`SnapshotKeeper`). A failure is
 * logged, never shown.
 */
export async function beginProgressSnapshot(
  user: ActingLearner,
  engine: LearningEngine,
  learner: Extract<LearnerContext, { kind: 'learner' }>,
): Promise<(state: LearnerState) => void> {
  const keeper = new SnapshotKeeper({ engine, snapshots: new PayloadProgressSnapshots(user) })
  let pending: PendingSnapshot
  try {
    pending = await keeper.begin(learner, new Date())
  } catch (error) {
    console.error('Could not begin the progress snapshot', error)
    return () => {}
  }
  return (state) => {
    try {
      after(async () => {
        try {
          await keeper.keep(pending, state)
        } catch (error) {
          console.error('Could not keep the progress snapshot', error)
        }
      })
    } catch (error) {
      // Outside a request (a script), there is nothing to schedule on.
      console.error('Could not schedule the progress snapshot', error)
    }
  }
}
