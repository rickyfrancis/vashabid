import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { PageContainer } from '@/components/layout/page-container'
import { TaskPlayer } from '@/components/player/task-player'
import { newDesign } from '@/features/design/rollout.server'
import { examParts } from '@/features/exam/parts'
import { requireExam } from '@/features/account-features/require-feature.server'
import { letterTask } from '@/features/exam-area/page-lookups.server'
import { writingServiceFor } from '@/features/exam-area/writing/service'
import { WritingScreen } from '@/features/exam-area/writing/writing-screen'
import type { Locale } from '@/features/i18n/types'
import { examPath } from '@/features/exams/paths'

/** Never shown from the client cache (#190): an exercise, a clock or a hand-in, whose state has moved on. */
export const unstable_dynamicStaleTime = 0

type WritingPageProps = { params: Promise<{ locale: Locale; task: string }> }

export async function generateMetadata({ params }: WritingPageProps): Promise<Metadata> {
  await requireExam('dtz-b1')
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'ExamWriting' })
  return { description: t('metadataDescription'), title: t('metadataTitle') }
}

/** A letter task with what the learner has written for it (#140). */
export default async function WritingPage({ params }: WritingPageProps) {
  const session = await requireExam('dtz-b1')
  const { user } = session
  const { task: id } = await params
  const [view, offer] = await Promise.all([letterTask(session, id), writingServiceFor(user).offer()])
  if (!view) notFound()
  if (await newDesign('players', user)) {
    const title = examParts.schreiben.label
    return (
      <TaskPlayer area="schreiben" onLeave={examPath('dtz-b1', 'practise')} title={title}>
        <WritingScreen account={Number(user.id)} key={view.task.id} offer={offer} view={view} />
      </TaskPlayer>
    )
  }

  return (
    <PageContainer className="py-5 sm:py-10" size="narrow">
      <WritingScreen account={Number(user.id)} key={view.task.id} offer={offer} view={view} />
    </PageContainer>
  )
}
