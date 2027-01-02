import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { requireExam } from '@/features/account-features/require-feature.server'
import { studyLanguageBootScript } from '@/features/exam-area/study/boot'
import { StrategyScreen } from '@/features/exam-area/study/study-screens'
import { studySource } from '@/features/exam-area/study/study.server'
import { DeviceChoiceScript } from '@/features/exam-area/study/view-script'
import type { Locale } from '@/features/i18n/types'

type FurtherPageProps = { params: Promise<{ locale: Locale; page: string }> }

/** The page by its name, in English and, where there is one, in German; nothing without an English text. */
async function versionsOf(name: string) {
  const source = studySource()
  const [english, german] = await Promise.all(
    (['en', 'de'] as const).map(async (language) => (await source.furtherPages('schreiben', language)).find(({ page }) => page === name)),
  )
  return english ? (german?.language === 'de' ? [english, german] : [english]) : null
}

export async function generateMetadata({ params }: FurtherPageProps): Promise<Metadata> {
  await requireExam('dtz-b1')
  const pages = await versionsOf((await params).page)
  return { title: pages ? `${pages[0].title} | Schreiben` : 'Schreiben' }
}

/** A further strategy page of Schreiben (#282), with the choice of English or German as on the main one. */
export default async function FurtherStrategyPage({ params }: FurtherPageProps) {
  await requireExam('dtz-b1')
  const pages = await versionsOf((await params).page)
  if (!pages) notFound()
  return (
    <>
      <DeviceChoiceScript script={studyLanguageBootScript} />
      <StrategyScreen pages={pages} />
    </>
  )
}
