import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { PageContainer } from '@/components/layout/page-container'
import { TaskPlayer } from '@/components/player/task-player'
import { newDesign } from '@/features/design/rollout.server'
import { examParts } from '@/features/exam/parts'
import { requireExam } from '@/features/account-features/require-feature.server'
import { ConversationScreen } from '@/features/exam-area/speaking/conversation/conversation-screen'
import { isConversationTask } from '@/features/exam-area/speaking/conversation/service'
import { SpeakingPractice } from '@/features/exam-area/speaking/practice/practice-screen'
import { speakingPracticeFor } from '@/features/exam-area/speaking/practice/service'
import { recordTask } from '@/features/exam-area/page-lookups.server'
import type { Locale } from '@/features/i18n/types'
import { examPath } from '@/features/exams/paths'

/** Never shown from the client cache (#190): an exercise, a clock or a hand-in, whose state has moved on. */
export const unstable_dynamicStaleTime = 0

type RecordPageProps = { params: Promise<{ locale: Locale; task: string }> }

export async function generateMetadata({ params }: RecordPageProps): Promise<Metadata> {
  await requireExam('dtz-b1')
  const { locale, task } = await params
  const t = await getTranslations({ locale, namespace: (await isConversationTask(task)) ? 'ExamConversation' : 'ExamSpeakingPractice' })
  return { description: t('metadataDescription'), title: t('metadataTitle') }
}

/** A task of Sprechen Teil 1 or 2 answered alone, recorded and written down (#149); Teil 3 with the AI partner (#155). */
export default async function RecordPage({ params }: RecordPageProps) {
  const session = await requireExam('dtz-b1')
  const { user } = session
  const found = await recordTask(session, (await params).task)
  if (!found) notFound()

  const inPlayer = await newDesign('players', user)
  if (found.kind === 'conversation') {
    if (inPlayer) {
      const title = examParts['sprechen-3'].label
      return (
        <TaskPlayer area="sprechen" onLeave={examPath('dtz-b1', 'practise')} title={title}>
          <ConversationScreen account={Number(user.id)} key={found.view.task.id} view={found.view} />
        </TaskPlayer>
      )
    }
    return (
      <PageContainer className="py-5 sm:py-10" size="narrow">
        <ConversationScreen account={Number(user.id)} key={found.view.task.id} view={found.view} />
      </PageContainer>
    )
  }

  const offer = await speakingPracticeFor(user).offer()
  if (inPlayer) {
    const title = examParts[found.view.task.part].label
    return (
      <TaskPlayer area="sprechen" onLeave={examPath('dtz-b1', 'practise')} title={title}>
        <SpeakingPractice account={Number(user.id)} key={found.view.task.id} offer={offer} view={found.view} />
      </TaskPlayer>
    )
  }
  return (
    <PageContainer className="py-5 sm:py-10" size="narrow">
      <SpeakingPractice account={Number(user.id)} key={found.view.task.id} offer={offer} view={found.view} />
    </PageContainer>
  )
}
