import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PageContainer } from '@/components/layout/page-container'
import { AppFrame } from '@/components/frame/app-frame'
import { requireFeature } from '@/features/account-features/require-feature.server'
import { readingPageMetadata } from '@/features/exam-area/reading/page.server'
import { ReadingScreen } from '@/features/exam-area/reading/reading-screen'
import { readingAttempt } from '@/features/exam-area/page-lookups.server'
import { newDesign } from '@/features/design/rollout.server'
import { ReadingPlayer } from '@/features/exam-area/reading/reading-player'
import { examParts } from '@/features/exam/parts'
import type { Locale } from '@/features/i18n/types'

type ReadingAttemptPageProps = { params: Promise<{ attempt: string; locale: Locale }> }

export const generateMetadata = ({ params }: ReadingAttemptPageProps): Promise<Metadata> => readingPageMetadata(params)

/** An attempt at a reading task (#139): to go on with, or with its result. */
export default async function ReadingAttemptPage({ params }: ReadingAttemptPageProps) {
  const session = await requireFeature('exam')
  const { attempt: id } = await params
  const found = await readingAttempt(session, id)
  if (!found) notFound()
  if (await newDesign('players', session.user)) {
    return (
      <AppFrame title={examParts[found.attempt.part].label}>
        <ReadingPlayer key={found.attempt.id} {...found} />
      </AppFrame>
    )
  }
  return (
    <PageContainer className="py-5 sm:py-8" size="narrow">
      <ReadingScreen key={found.attempt.id} {...found} />
    </PageContainer>
  )
}
