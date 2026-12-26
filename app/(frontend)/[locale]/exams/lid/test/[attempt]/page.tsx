import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { TaskPlayer } from '@/components/player/task-player'
import { newDesign } from '@/features/design/rollout.server'
import { requireExam } from '@/features/account-features/require-feature.server'
import { ExamPageFrame } from '@/features/exam-area/exam-page-frame'
import { LidTestScreen } from '@/features/exam-area/lid/test-screen'
import { lidTest } from '@/features/exam-area/page-lookups.server'
import { keptFrom } from '@/features/exam-area/origin'
import { examPageMetadata } from '@/features/exam-area/page.server'
import type { Locale } from '@/features/i18n/types'
import { examPath } from '@/features/exams/paths'

/** Never shown from the client cache (#190): an exercise, a clock or a hand-in, whose state has moved on. */
export const unstable_dynamicStaleTime = 0

type LidTestPageProps = { params: Promise<{ attempt: string; locale: Locale }>; searchParams: Promise<{ from?: string | string[] }> }

export const generateMetadata = ({ params }: LidTestPageProps): Promise<Metadata> => examPageMetadata(params, 'lid')

/** A test "Leben in Deutschland" (#152): to go on with while its time lasts, or with its result. */
export default async function LidTestPage({ params, searchParams }: LidTestPageProps) {
  const session = await requireExam('lid')
  const { attempt, locale } = await params
  const test = await lidTest(session, attempt)
  if (!test) notFound()
  const t = await getTranslations({ locale, namespace: 'ExamLid' })
  if (await newDesign('players', session.user)) {
    return (
      <TaskPlayer area="lid" onLeave={keptFrom(examPath('lid'), (await searchParams).from)} title={t('testHeading')} titleLang={locale}>
        <LidTestScreen key={`${test.id}-${test.kind}`} test={test} />
      </TaskPlayer>
    )
  }
  return (
    <ExamPageFrame title={t('testHeading')}>
      <LidTestScreen key={`${test.id}-${test.kind}`} test={test} />
    </ExamPageFrame>
  )
}
