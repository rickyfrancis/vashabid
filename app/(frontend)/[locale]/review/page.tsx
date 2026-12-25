import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { TaskPlayer } from '@/components/player/task-player'
import { hasExam } from '@/features/account-features/features'
import { getSession } from '@/features/auth/session.server'
import { newDesign } from '@/features/design/rollout.server'
import { originOf } from '@/features/exam-area/origin'
import { BackToExamFrom } from '@/features/exam-area/back-to-exam-from'
import type { Locale } from '@/features/i18n/types'
import { getLearnerState } from '@/features/learning/learner-state.server'
import { retiredWordsForSession } from '@/features/learning/retired-words.server'
import { reviewForSession } from '@/features/learning/review.server'
import { ReviewPageContent } from '@/features/learning/review-screen'
import { examPath } from '@/features/exams/paths'

/** Never shown from the client cache (#190): an exercise, a clock or a hand-in, whose state has moved on. */
export const unstable_dynamicStaleTime = 0

type ReviewPageProps = {
  params: Promise<{ locale: Locale }>
}

export async function generateMetadata({ params }: ReviewPageProps): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'Review' })
  return { description: t('metadataDescription'), title: t('metadataTitle') }
}

/**
 * The review screen. A learner sees their retired words (#41) and what waits
 * (nothing is introduced until they start); a visitor is asked to sign up.
 * Loading the learner's state keeps the day's progress snapshot (#40).
 */
export default async function ReviewPage({ params, searchParams }: ReviewPageProps & { searchParams: Promise<{ from?: string | string[] }> }) {
  const [{ locale }, { from }, session] = await Promise.all([params, searchParams, getSession()])
  const [review, retired] = await Promise.all([reviewForSession(), retiredWordsForSession(), getLearnerState()])
  const [preview, retiredWords] = await Promise.all([
    review ? review.service.preview(review.learner) : null,
    retired ? retired.service.list(retired.learner) : [],
  ])

  const content = <ReviewPageContent preview={preview} retiredWords={retiredWords} />
  // A visitor is only asked to sign up: no player for that.
  if (preview && session?.user && (await newDesign('players', session.user))) {
    const t = await getTranslations({ locale, namespace: 'Review' })
    const back = originOf(from) === 'exam' && hasExam(session.user, 'dtz-b1') ? examPath('dtz-b1') : '/'
    return (
      <TaskPlayer area="neutral" onLeave={back} title={t('title')} titleLang={locale}>
        {content}
      </TaskPlayer>
    )
  }
  return (
    <>
      <BackToExamFrom from={from} />
      {content}
    </>
  )
}
