import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { lidTopics } from '@/features/exam/lid'
import { ExamPageFrame } from '@/features/exam-area/exam-page-frame'
import { LidPractice } from '@/features/exam-area/lid/practice-screen'
import { lidServiceFor } from '@/features/exam-area/lid/service'
import { examPageMetadata } from '@/features/exam-area/page.server'
import type { Locale } from '@/features/i18n/types'

type LidQuizPageProps = { params: Promise<{ locale: Locale; topic: string }> }

export const generateMetadata = ({ params }: LidQuizPageProps): Promise<Metadata> => examPageMetadata(params, 'lid')

/** A round of a quiz by topic "Leben in Deutschland" (#152): no clock, the right answer after each question. */
export default async function LidQuizPage({ params }: LidQuizPageProps) {
  const { user } = await requireFeature('exam')
  const { topic } = await params
  if (!Object.hasOwn(lidTopics, topic)) notFound()
  const key = topic as keyof typeof lidTopics
  const questions = await lidServiceFor(user).quiz(key, Math.random)
  return (
    <ExamPageFrame lang="de" title={lidTopics[key]}>
      <LidPractice kind="quiz" questions={questions} topic={key} />
    </ExamPageFrame>
  )
}
