import { useLocale, useTranslations } from 'next-intl'

import { buttonStyles, Card } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import { ExamPageFrame } from '../exam-page-frame'
import { BeginMockForm } from './begin-mock-form'
import type { MockFormListing } from './types'
import { examPath } from '@/features/exams/paths'

/**
 * The practice exams to take as on the day (#151), and the mock that is open. While one is open, no answer key, no marks
 * typed in, and not the questions of its form: they would tell what it asks or what is right.
 */
export function MockList({ forms, open, openForm = null }: { forms: MockFormListing[]; open: null | number; openForm?: null | number }) {
  const t = useTranslations('ExamMock')
  const locale = useLocale()
  return (
    <ExamPageFrame intro={t('intro')} title={t('title')}>
      <ul className="list-disc space-y-1 pl-5 leading-7">
        {(['rulesClock', 'rulesOnce', 'rulesChange', 'rulesResult', 'rulesSprechen'] as const).map((rule) => <li key={rule}>{t(rule)}</li>)}
      </ul>
      {open !== null ? (
        <Card className="space-y-3 p-4">
          <p className="font-semibold text-foreground">{t('openTitle')}</p>
          <p className="leading-7">{t('whileOpen')}</p>
          <Link className={buttonStyles({ className: 'w-full', size: 'lg' })} href={examPath('dtz-b1', 'mock', open)}>{t('goOn')}</Link>
        </Card>
      ) : null}
      <section aria-labelledby="forms-title" className="space-y-3">
        <h2 className="font-display text-2xl font-semibold text-foreground" id="forms-title">{t('formsTitle')}</h2>
        {forms.length === 0 ? <p>{t('none')}</p> : null}
        {forms.map((form) => (
          <Card aria-labelledby={`form-${form.number}`} className="space-y-3 p-4" key={form.number} role="region">
            <h3 className="text-lg font-semibold text-foreground" id={`form-${form.number}`} lang="de">{form.title}</h3>
            {form.done > 0 ? <p className="text-sm text-muted">{t('doneBefore', { count: form.done })}</p> : null}
            {form.status !== 'available' ? (
              <p className="text-muted">{t(`unavailable.${form.status}`)}</p>
            ) : open === null ? (
              <BeginMockForm locale={locale} number={form.number} />
            ) : null}
            {form.status === 'available' ? (
              <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
                <a className="font-semibold text-brand-700 underline underline-offset-4 dark:text-brand-300" href={`/${locale}${examPath('dtz-b1', 'mock', 'forms', form.number, 'answer-sheet')}`}>{t('answerSheet')}</a>
                {open === null || form.number !== openForm ? <a className="font-semibold text-brand-700 underline underline-offset-4 dark:text-brand-300" href={`/${locale}${examPath('dtz-b1', 'mock', 'forms', form.number, 'questions')}`}>{t('questions')}</a> : null}
                {open === null ? <a className="font-semibold text-brand-700 underline underline-offset-4 dark:text-brand-300" href={`/${locale}${examPath('dtz-b1', 'mock', 'forms', form.number, 'key')}`}>{t('key')}</a> : null}
                {open === null ? <Link className="font-semibold text-brand-700 underline underline-offset-4 dark:text-brand-300" href={examPath('dtz-b1', 'mock', 'forms', form.number, 'marks')}>{t('marks.link')}</Link> : null}
              </div>
            ) : null}
          </Card>
        ))}
      </section>
    </ExamPageFrame>
  )
}
