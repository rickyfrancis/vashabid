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
  const service = readingServiceFor(user)
  const attempt = /^\d+$/.test(id) ? await service.attempt(Number(id), new Date()) : null
  if (!attempt) notFound()

  // Only for the link after the result.
  const tasks = attempt.kind === 'finished' ? (await service.items.overview(new Date())).tasks : []
  const next = tasks.find((task) => task.part === attempt.part && task.id !== attempt.task)
  return (
    <PageContainer className="py-5 sm:py-8" size="narrow">
      <ReadingScreen attempt={attempt} key={attempt.id} nextTaskId={next?.id ?? null} />
    </PageContainer>
  )
}
