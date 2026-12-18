import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { ExamPageFrame } from '@/features/exam-area/exam-page-frame'
import { MarksForm } from '@/features/exam-area/mock/marks-form'
import { mockPageMetadata } from '@/features/exam-area/mock/page.server'
import { mockServiceFor } from '@/features/exam-area/mock/service'
import type { Locale } from '@/features/i18n/types'

type MarksPageProps = { params: Promise<{ form: string; locale: Locale }> }

export const generateMetadata = ({ params }: MarksPageProps): Promise<Metadata> => mockPageMetadata(params)

/** The marks of a printed answer sheet of a form, typed in to be scored (#151). */
export default async function MarksPage({ params }: MarksPageProps) {
  const { user } = await requireFeature('exam')
  const { form, locale } = await params
  const sheet = /^\d+$/.test(form) ? await mockServiceFor(user).sheet(Number(form)) : null
  if (!sheet) notFound()
  const t = await getTranslations({ locale, namespace: 'ExamMock.marks' })
  return (
    <ExamPageFrame intro={t('intro')} title={t('title')}>
      <p className="font-semibold text-foreground" lang="de">{sheet.form.title}</p>
      <MarksForm sheet={sheet} />
    </ExamPageFrame>
  )
}
