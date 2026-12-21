import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { StudyLetterScreen } from '@/features/exam-area/study/study-screens'
import { studiedKeys, studySource } from '@/features/exam-area/study/study.server'
import { studyViewBootScript } from '@/features/exam-area/study/boot'
import { DeviceChoiceScript } from '@/features/exam-area/study/view-script'
import type { Locale } from '@/features/i18n/types'

type StudyLetterPageProps = { params: Promise<{ key: string; locale: Locale }> }

export async function generateMetadata({ params }: StudyLetterPageProps): Promise<Metadata> {
  await requireFeature('exam')
  const { key, locale } = await params
  const t = await getTranslations({ locale, namespace: 'ExamStudy' })
  const view = await studySource().letterView(key)
  return { description: t('metadataDescription'), title: view ? `${view.letter.title} | ${t('metadataTitle')}` : t('metadataTitle') }
}

/** A study letter (#195). A plain GET page: the installed app keeps it for offline reading after one visit. */
export default async function StudyLetterPage({ params }: StudyLetterPageProps) {
  const session = await requireFeature('exam')
  const { key } = await params
  const source = studySource()
  const [view, letters, studied] = await Promise.all([source.letterView(key), source.letters(), studiedKeys()])
  if (!view) notFound()
  return (
    <>
      <DeviceChoiceScript script={studyViewBootScript} />
      <StudyLetterScreen account={session.user.id} letters={letters} studied={studied.includes(key)} view={view} />
    </>
  )
}
