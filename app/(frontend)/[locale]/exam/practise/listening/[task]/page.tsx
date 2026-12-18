import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { BeginListeningContent } from '@/features/exam-area/listening/begin-page-content'
import { listeningPageMetadata } from '@/features/exam-area/listening/page.server'
import { listeningServiceFor } from '@/features/exam-area/listening/service'
import { redirect } from '@/features/i18n/navigation'
import type { Locale } from '@/features/i18n/types'

type BeginListeningPageProps = { params: Promise<{ locale: Locale; task: string }> }

export const generateMetadata = ({ params }: BeginListeningPageProps): Promise<Metadata> => listeningPageMetadata(params)

/** A listening task to begin (#146); one that is begun goes on. A task without its recording is not there. */
export default async function BeginListeningPage({ params }: BeginListeningPageProps) {
  const { user } = await requireFeature('exam')
  const { locale, task: id } = await params
  const service = listeningServiceFor(user)
  const task = /^\d+$/.test(id) ? await service.items.task(Number(id), new Date()) : null
  const seconds = task && (await service.recordingSeconds(task.id))
  if (!task || !seconds) notFound()
  if (task.open !== null) redirect({ href: `/exam/practise/listening/attempt/${task.open}`, locale })
  return <BeginListeningContent seconds={seconds} task={task} />
}
