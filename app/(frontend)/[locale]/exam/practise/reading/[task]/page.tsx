import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { BeginPageContent } from '@/features/exam-area/reading/begin-page-content'
import { readingPageMetadata } from '@/features/exam-area/reading/page.server'
import { readingServiceFor } from '@/features/exam-area/reading/service'
import { redirect } from '@/features/i18n/navigation'
import type { Locale } from '@/features/i18n/types'

type BeginReadingPageProps = { params: Promise<{ locale: Locale; task: string }> }

export const generateMetadata = ({ params }: BeginReadingPageProps): Promise<Metadata> => readingPageMetadata(params)

/** A reading task to begin (#139); one that is begun goes on. */
export default async function BeginReadingPage({ params }: BeginReadingPageProps) {
  const { user } = await requireFeature('exam')
  const { locale, task: id } = await params
  const task = /^\d+$/.test(id) ? await readingServiceFor(user).items.task(Number(id), new Date()) : null
  if (!task) notFound()
  if (task.open !== null) redirect({ href: `/exam/practise/reading/attempt/${task.open}`, locale })
  return <BeginPageContent task={task} />
}
