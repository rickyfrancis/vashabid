import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PageContainer } from '@/components/layout/page-container'
import { TaskPlayer } from '@/components/player/task-player'
import { newDesign } from '@/features/design/rollout.server'
import { examParts } from '@/features/exam/parts'
import { requireExam } from '@/features/account-features/require-feature.server'
import { mockPageMetadata } from '@/features/exam-area/mock/page.server'
import { SpeakingPractice } from '@/features/exam-area/speaking/practice/practice-screen'
import { speakingPracticeFor } from '@/features/exam-area/speaking/practice/service'
import { mockRecordTask } from '@/features/exam-area/page-lookups.server'
import type { Locale } from '@/features/i18n/types'
import { examPath } from '@/features/exams/paths'

/** Never shown from the client cache (#190): an exercise, a clock or a hand-in, whose state has moved on. */
export const unstable_dynamicStaleTime = 0

type MockRecordPageProps = { params: Promise<{ locale: Locale; mock: string; task: string }> }

export const generateMetadata = ({ params }: MockRecordPageProps): Promise<Metadata> => mockPageMetadata(params)

/** Part 1 or 2 of a mock exam's Sprechen done alone, with recordings (#151), once its written exam is closed. */
export default async function MockRecordPage({ params }: MockRecordPageProps) {
  const session = await requireExam('dtz-b1')
  const { user } = session
  const { mock, task } = await params
  const [view, offer] = await Promise.all([mockRecordTask(session, mock, task), speakingPracticeFor(user).offer()])
  if (!view) notFound()
  if (await newDesign('players', user)) {
    const title = examParts[view.task.part].label
    return (
      <TaskPlayer area="sprechen" onLeave={examPath('dtz-b1', 'mock', mock, 'speaking')} title={title}>
        <SpeakingPractice account={Number(user.id)} key={view.task.id} mock={Number(mock)} offer={offer} view={view} />
      </TaskPlayer>
    )
  }

  return (
    <PageContainer className="py-5 sm:py-10" size="narrow">
      <SpeakingPractice account={Number(user.id)} key={view.task.id} mock={Number(mock)} offer={offer} view={view} />
    </PageContainer>
  )
}
