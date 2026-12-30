import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { buttonStyles } from '@/components/ui'
import { requireExam } from '@/features/account-features/require-feature.server'
import { ExamPageFrame } from '@/features/exam-area/exam-page-frame'
import { MarksForm } from '@/features/exam-area/mock/marks-form'
import { mockPageMetadata } from '@/features/exam-area/mock/page.server'
import { mockServiceFor } from '@/features/exam-area/mock/service'
import { PayloadExamProfiles } from '@/features/exam-area/profile-repository'
import { Link } from '@/features/i18n/navigation'
import { mockSheet } from '@/features/exam-area/page-lookups.server'
import type { Locale } from '@/features/i18n/types'
import { examPath } from '@/features/exams/paths'

/** Never shown from the client cache (#190): an exercise, a clock or a hand-in, whose state has moved on. */
export const unstable_dynamicStaleTime = 0

type MarksPageProps = { params: Promise<{ form: string; locale: Locale }> }

export const generateMetadata = ({ params }: MarksPageProps): Promise<Metadata> => mockPageMetadata(params)

/**
 * The marks of a printed answer sheet of a form, typed in to be scored (#151). Not while a mock is open: the result of
 * the marks would show the key (the service refuses them then, too).
 */
export default async function MarksPage({ params }: MarksPageProps) {
  const session = await requireExam('dtz-b1')
  const { form, locale } = await params
  const service = mockServiceFor(session.user)
  const sheet = await mockSheet(session, form)
  if (!sheet) notFound()
  const t = await getTranslations({ locale, namespace: 'ExamMock' })
  const [{ open }, { look }] = await Promise.all([service.forms(new Date()), new PayloadExamProfiles(session.user).findSheetSettings()])
  return (
    <ExamPageFrame intro={t('marks.intro')} title={t('marks.title')}>
      <p className="font-semibold text-foreground" lang="de">{sheet.form.title}</p>
      {open === null ? (
        <MarksForm look={look} sheet={sheet} />
      ) : (
        <div className="space-y-3">
          <p className="leading-7">{t('marks.whileOpen')}</p>
          <Link className={buttonStyles({ className: 'w-full', size: 'lg' })} href={examPath('dtz-b1', 'mock', open)}>{t('goOn')}</Link>
        </div>
      )}
    </ExamPageFrame>
  )
}
