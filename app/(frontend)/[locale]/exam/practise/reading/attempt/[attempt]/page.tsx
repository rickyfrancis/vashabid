import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PageContainer } from '@/components/layout/page-container'
import { requireFeature } from '@/features/account-features/require-feature.server'
import { readingPageMetadata } from '@/features/exam-area/reading/page.server'
import { ReadingScreen } from '@/features/exam-area/reading/reading-screen'
import { readingServiceFor } from '@/features/exam-area/reading/service'
import type { Locale } from '@/features/i18n/types'

type ReadingAttemptPageProps = { params: Promise<{ attempt: string; locale: Locale }> }

export const generateMetadata = ({ params }: ReadingAttemptPageProps): Promise<Metadata> => readingPageMetadata(params)

/** An attempt at a reading task (#139): to go on with, or with its result. */
export default async function ReadingAttemptPage({ params }: ReadingAttemptPageProps) {
  const { user } = await requireFeature('exam')
  const { attempt: id } = await params
  const found = /^\d+$/.test(id) ? await readingServiceFor(user).result(Number(id), new Date()) : null
  if (!found) notFound()
  return (
    <PageContainer className="py-5 sm:py-8" size="narrow">
      <ReadingScreen key={found.attempt.id} {...found} />
    </PageContainer>
  )
}
