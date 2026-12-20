import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PageContainer } from '@/components/layout/page-container'
import { requireFeature } from '@/features/account-features/require-feature.server'
import { ListeningScreen } from '@/features/exam-area/listening/listening-screen'
import { listeningPageMetadata } from '@/features/exam-area/listening/page.server'
import { listeningAttempt } from '@/features/exam-area/page-lookups.server'
import { newDesign } from '@/features/design/rollout.server'
import { ListeningPlayer } from '@/features/exam-area/listening/listening-player'
import { examParts } from '@/features/exam/parts'
import type { Locale } from '@/features/i18n/types'

/** Never shown from the client cache (#190): an exercise, a clock or a hand-in, whose state has moved on. */
export const unstable_dynamicStaleTime = 0

type ListeningAttemptPageProps = { params: Promise<{ attempt: string; locale: Locale }> }

export const generateMetadata = ({ params }: ListeningAttemptPageProps): Promise<Metadata> => listeningPageMetadata(params)

/** An attempt at a listening task (#146): to go on with, or with its result and transcript. */
export default async function ListeningAttemptPage({ params }: ListeningAttemptPageProps) {
  const session = await requireFeature('exam')
  const { attempt: id } = await params
  const found = await listeningAttempt(session, id)
  if (!found) notFound()
  if (await newDesign('players', session.user)) {
    return <ListeningPlayer key={found.attempt.id} {...found} />
  }
  return (
    <PageContainer className="py-5 sm:py-8" size="narrow">
      <ListeningScreen key={found.attempt.id} {...found} />
    </PageContainer>
  )
}
