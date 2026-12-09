import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import type { Locale } from '@/features/i18n/types'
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
 * The review screen. A learner sees what waits (nothing is introduced until
 * they start); a visitor is asked to sign up.
 */
export default async function ReviewPage() {
  const review = await reviewForSession()
  const preview = review ? await review.service.preview(review.learner) : null

  return <ReviewPageContent preview={preview} />
}
