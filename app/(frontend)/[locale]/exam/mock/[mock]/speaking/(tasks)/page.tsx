import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PageContainer } from '@/components/layout/page-container'
import { AppFrame } from '@/components/frame/app-frame'
import { TaskPlayer } from '@/components/player/task-player'
import { newDesign } from '@/features/design/rollout.server'
import { examParts } from '@/features/exam/parts'
import { requireFeature } from '@/features/account-features/require-feature.server'
import { MockSpeaking } from '@/features/exam-area/mock/mock-speaking'
import { mockPageMetadata } from '@/features/exam-area/mock/page.server'
import { mockSpeaking } from '@/features/exam-area/page-lookups.server'
import type { Locale } from '@/features/i18n/types'

type MockSpeakingPageProps = { params: Promise<{ locale: Locale; mock: string }> }

export const generateMetadata = ({ params }: MockSpeakingPageProps): Promise<Metadata> => mockPageMetadata(params)

/** Sprechen of a mock exam (#151), with a partner or alone, once its written exam is closed. */
export default async function MockSpeakingPage({ params }: MockSpeakingPageProps) {
  const session = await requireFeature('exam')
  const { mock } = await params
  const found = await mockSpeaking(session, mock)
  if (!found) notFound()
  const { alone, tasks } = found
  if (await newDesign('players', session.user)) {
    return (
      <AppFrame title="Sprechen">
        <TaskPlayer area="sprechen" onLeave={`/exam/mock/${mock}`} title="Sprechen">
          <MockSpeaking alone={alone} mock={Number(mock)} tasks={tasks} />
        </TaskPlayer>
      </AppFrame>
    )
  }
  return (
    <PageContainer className="py-5 sm:py-8" size="narrow">
      <MockSpeaking alone={alone} mock={Number(mock)} tasks={tasks} />
    </PageContainer>
  )
}
