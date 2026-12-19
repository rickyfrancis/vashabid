import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { BackToExamFrom } from '@/features/exam-area/back-to-exam-from'
import type { Locale } from '@/features/i18n/types'
import { getLearnerState } from '@/features/learning/learner-state.server'
import { retiredWordsForSession } from '@/features/learning/retired-words.server'
import { reviewForSession } from '@/features/learning/review.server'
import { ReviewPageContent } from '@/features/learning/review-screen'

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
export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ from?: string | string[] }> }) {
  const { from } = await searchParams
  const [review, retired] = await Promise.all([reviewForSession(), retiredWordsForSession(), getLearnerState()])
  const [preview, retiredWords] = await Promise.all([
    review ? review.service.preview(review.learner) : null,
    retired ? retired.service.list(retired.learner) : [],
  ])

  return (
    <>
      <BackToExamFrom from={from} />
      <ReviewPageContent preview={preview} retiredWords={retiredWords} />
    </>
  )
}
