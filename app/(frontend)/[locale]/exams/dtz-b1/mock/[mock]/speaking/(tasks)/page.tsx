import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PageContainer } from '@/components/layout/page-container'
import { TaskPlayer } from '@/components/player/task-player'
import { newDesign } from '@/features/design/rollout.server'
import { requireExam } from '@/features/account-features/require-feature.server'
import { MockSpeaking } from '@/features/exam-area/mock/mock-speaking'
import { mockPageMetadata } from '@/features/exam-area/mock/page.server'
import { mockSpeaking } from '@/features/exam-area/page-lookups.server'
import type { Locale } from '@/features/i18n/types'
import { examPath } from '@/features/exams/paths'

/** Never shown from the client cache (#190): an exercise, a clock or a hand-in, whose state has moved on. */
export const unstable_dynamicStaleTime = 0

type MockSpeakingPageProps = { params: Promise<{ locale: Locale; mock: string }> }

export const generateMetadata = ({ params }: MockSpeakingPageProps): Promise<Metadata> => mockPageMetadata(params)

/** Sprechen of a mock exam (#151), with a partner or alone, once its written exam is closed. */
export default async function MockSpeakingPage({ params }: MockSpeakingPageProps) {
  const session = await requireExam('dtz-b1')
  const { mock } = await params
  const found = await mockSpeaking(session, mock)
  if (!found) notFound()
  const { alone, tasks } = found
  if (await newDesign('players', session.user)) {
    return (
      <TaskPlayer area="sprechen" onLeave={examPath('dtz-b1', 'mock', mock)} title="Sprechen">
        <MockSpeaking alone={alone} mock={Number(mock)} tasks={tasks} />
      </TaskPlayer>
    )
  }
  return (
    <PageContainer className="py-5 sm:py-8" size="narrow">
      <MockSpeaking alone={alone} mock={Number(mock)} tasks={tasks} />
    </PageContainer>
  )
}
