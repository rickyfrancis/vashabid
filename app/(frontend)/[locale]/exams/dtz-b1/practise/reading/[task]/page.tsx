import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { requireExam } from '@/features/account-features/require-feature.server'
import { BeginPageContent } from '@/features/exam-area/reading/begin-page-content'
import { readingPageMetadata } from '@/features/exam-area/reading/page.server'
import { readingToBegin } from '@/features/exam-area/page-lookups.server'
import { redirect } from '@/features/i18n/navigation'
import type { Locale } from '@/features/i18n/types'
import { examPath } from '@/features/exams/paths'

/** Never shown from the client cache (#190): an exercise, a clock or a hand-in, whose state has moved on. */
export const unstable_dynamicStaleTime = 0

type BeginReadingPageProps = { params: Promise<{ locale: Locale; task: string }> }

export const generateMetadata = ({ params }: BeginReadingPageProps): Promise<Metadata> => readingPageMetadata(params)

/** A reading task to begin (#139); one that is begun goes on. */
export default async function BeginReadingPage({ params }: BeginReadingPageProps) {
  const session = await requireExam('dtz-b1')
  const { locale, task: id } = await params
  const task = await readingToBegin(session, id)
  if (!task) notFound()
  if (task.open !== null) redirect({ href: examPath('dtz-b1', 'practise', 'reading', 'attempt', task.open), locale })
  return <BeginPageContent task={task} />
}
