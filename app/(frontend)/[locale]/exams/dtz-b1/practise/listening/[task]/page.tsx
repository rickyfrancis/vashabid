import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { requireExam } from '@/features/account-features/require-feature.server'
import { BeginListeningContent } from '@/features/exam-area/listening/begin-page-content'
import { listeningPageMetadata } from '@/features/exam-area/listening/page.server'
import { listeningToBegin } from '@/features/exam-area/page-lookups.server'
import { redirect } from '@/features/i18n/navigation'
import type { Locale } from '@/features/i18n/types'
import { examPath } from '@/features/exams/paths'

/** Never shown from the client cache (#190): an exercise, a clock or a hand-in, whose state has moved on. */
export const unstable_dynamicStaleTime = 0

type BeginListeningPageProps = { params: Promise<{ locale: Locale; task: string }> }

export const generateMetadata = ({ params }: BeginListeningPageProps): Promise<Metadata> => listeningPageMetadata(params)

/** A listening task to begin (#146); one that is begun goes on. A task without its recording is not there. */
export default async function BeginListeningPage({ params }: BeginListeningPageProps) {
  const session = await requireExam('dtz-b1')
  const { locale, task: id } = await params
  const found = await listeningToBegin(session, id)
  if (!found) notFound()
  const { seconds, task } = found
  if (task.open !== null) redirect({ href: examPath('dtz-b1', 'practise', 'listening', 'attempt', task.open), locale })
  return <BeginListeningContent seconds={seconds} task={task} />
}
