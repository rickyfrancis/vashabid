import 'server-only'

import { getSession } from '@/features/auth/session.server'
import type { Session } from '@/features/auth/types'
import { getLearningSetup } from '@/features/learning-options/learning-setup.server'
import { DEFAULT_DAILY_NEW_WORD_LIMIT } from '@/features/learning-options/options'
import { hasFeature } from '@/features/account-features/features'
import { defaultExamCardOptions, defaultReviewCardOptions, type ReviewCardOptions } from '@/features/learning-options/review-card-options'
import { PayloadMemoryHooks } from '@/features/memory-hooks/repository'
import { MemoryHookService } from '@/features/memory-hooks/service'
import { HiddenWordRepository } from '@/features/words/sentence-word-repository'
import { PayloadCollocationPairs } from './collocation-repository'
import { PayloadSharedSentences } from './shared-sentences-repository'
import { PayloadExamCardContent, PayloadExamPhrases } from './phrase-cards-repository'
import { PayloadPresentForms } from './form-cards-repository'
import { PayloadPatternAdjectives, PayloadPatternNouns } from './patterns-repository'
import { createFsrsScheduler } from './fsrs-scheduler'
import { actingUser } from './learner-state.server'
import { PayloadContentIndex, PayloadVocabularyRepository } from './repository'
import { PayloadReviewContent } from './review-content'
import { ReviewEngine } from './review-engine'
import { PayloadCardFacts, PayloadReviewCards } from './review-repository'
import { ReviewService } from './review-service'
import type { SchedulerProvider } from './scheduler'
import type { LearnerContext } from './types'

let scheduler: Promise<SchedulerProvider> | undefined

/** The learner's review card options; phrase and mistake cards (#147) only for an account with the exam area. */
function reviewCardsOf(session: Session): ReviewCardOptions {
  const { exam, ...options } = session.profile?.reviewCards ?? defaultReviewCardOptions
  return hasFeature(session.user, 'exam') ? { ...options, exam: exam ?? defaultExamCardOptions } : options
}

/** The FSRS provider, made once per server process. */
export function fsrs(): Promise<SchedulerProvider> {
  scheduler ??= createFsrsScheduler()
  return scheduler
}

/**
 * The signed-in learner's review service with its learner context (the
 * profile's daily new-word limit and their learning options); null for a
 * visitor.
 */
export async function reviewForSession(): Promise<{
  learner: Extract<LearnerContext, { kind: 'learner' }>
  service: ReviewService
} | null> {
  const [session, setup] = await Promise.all([getSession(), getLearningSetup()])
  if (!session) return null

  const user = actingUser(session)
  const collocations = new PayloadCollocationPairs()
  const engine = new ReviewEngine({
    cards: new PayloadReviewCards(user),
    collocations,
    content: new PayloadContentIndex(),
    facts: new PayloadCardFacts(),
    patternAdjectives: new PayloadPatternAdjectives(),
    patternNouns: new PayloadPatternNouns(),
    presentForms: new PayloadPresentForms(),
    scheduler: await fsrs(),
    vocabulary: new PayloadVocabularyRepository(user),
  })
  return {
    learner: {
      dailyNewWordLimit: session.profile?.dailyNewWordLimit ?? DEFAULT_DAILY_NEW_WORD_LIMIT,
      genderImages: session.profile?.genderImages !== false,
      id: user.id,
      kind: 'learner',
      options: setup.options,
      review: reviewCardsOf(session),
    },
    service: new ReviewService(engine, new PayloadReviewContent(), undefined, {
      collocations,
      examCards: new PayloadExamCardContent(),
      hiddenWords: new HiddenWordRepository(),
      memoryHooks: new MemoryHookService(new PayloadMemoryHooks(user)),
      sentences: new PayloadSharedSentences(),
    }),
  }
}
