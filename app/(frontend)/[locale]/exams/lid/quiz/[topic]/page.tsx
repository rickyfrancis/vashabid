import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { TaskPlayer } from '@/components/player/task-player'
import { newDesign } from '@/features/design/rollout.server'
import { requireExam } from '@/features/account-features/require-feature.server'
import { lidTopics } from '@/features/exam/lid'
import { ExamPageFrame } from '@/features/exam-area/exam-page-frame'
import { LidPractice } from '@/features/exam-area/lid/practice-screen'
import { lidServiceFor } from '@/features/exam-area/lid/service'
import { lidQuizTopic } from '@/features/exam-area/page-lookups.server'
import { keptFrom } from '@/features/exam-area/origin'
import { examPageMetadata } from '@/features/exam-area/page.server'
import type { Locale } from '@/features/i18n/types'
import { examPath } from '@/features/exams/paths'

/** Never shown from the client cache (#190): an exercise, a clock or a hand-in, whose state has moved on. */
export const unstable_dynamicStaleTime = 0

type LidQuizPageProps = { params: Promise<{ locale: Locale; topic: string }>; searchParams: Promise<{ from?: string | string[] }> }

export const generateMetadata = ({ params }: LidQuizPageProps): Promise<Metadata> => examPageMetadata(params, 'lid')

/** A round of a quiz by topic "Leben in Deutschland" (#152): no clock, the right answer after each question. */
export default async function LidQuizPage({ params, searchParams }: LidQuizPageProps) {
  const session = await requireExam('lid')
  const key = await lidQuizTopic(session, (await params).topic)
  if (!key) notFound()
  const questions = await lidServiceFor(session.user).quiz(key, Math.random)
  if (await newDesign('players', session.user)) {
    return (
      <TaskPlayer area="lid" onLeave={keptFrom(examPath('lid'), (await searchParams).from)} title={lidTopics[key]}>
        <LidPractice kind="quiz" questions={questions} topic={key} />
      </TaskPlayer>
    )
  }
  return (
    <ExamPageFrame lang="de" title={lidTopics[key]}>
      <LidPractice kind="quiz" questions={questions} topic={key} />
    </ExamPageFrame>
  )
}
