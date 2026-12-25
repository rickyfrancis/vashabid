import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { PageContainer } from '@/components/layout/page-container'
import { TaskPlayer } from '@/components/player/task-player'
import { newDesign } from '@/features/design/rollout.server'
import { examParts } from '@/features/exam/parts'
import { requireExam } from '@/features/account-features/require-feature.server'
import { speakingTask } from '@/features/exam-area/page-lookups.server'
import { speakingServiceFor } from '@/features/exam-area/speaking/service'
import { SpeakingScreen } from '@/features/exam-area/speaking/speaking-screen'
import type { Locale } from '@/features/i18n/types'
import { examPath } from '@/features/exams/paths'

/** Never shown from the client cache (#190): an exercise, a clock or a hand-in, whose state has moved on. */
export const unstable_dynamicStaleTime = 0

type SpeakingPageProps = { params: Promise<{ locale: Locale; task: string }> }

export async function generateMetadata({ params }: SpeakingPageProps): Promise<Metadata> {
  await requireExam('dtz-b1')
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'ExamSpeaking' })
  return { description: t('metadataDescription'), title: t('metadataTitle') }
}

/** A speaking task for two people (#136). */
export default async function SpeakingPage({ params }: SpeakingPageProps) {
  const session = await requireExam('dtz-b1')
  const { task: id } = await params
  const [task, tasks] = await Promise.all([speakingTask(session, id), speakingServiceFor(session.user).tasks()])
  if (!task) notFound()

  const next = tasks.find((other) => other.part === task.part && other.id !== task.id)
  if (await newDesign('players', session.user)) {
    return (
      <TaskPlayer area="sprechen" onLeave={examPath('dtz-b1', 'practise')} title={examParts[task.part].label}>
        <SpeakingScreen key={task.id} nextTaskId={next?.id ?? null} task={task} />
      </TaskPlayer>
    )
  }
  return (
    <PageContainer className="py-5 sm:py-10" size="narrow">
      <SpeakingScreen key={task.id} nextTaskId={next?.id ?? null} task={task} />
    </PageContainer>
  )
}
