import { useFormatter, useTranslations } from 'next-intl'

import { Link } from '@/features/i18n/navigation'
import { ExamPageFrame } from './exam-page-frame'
import { ExamProfileForm } from './exam-profile-form'
import { MockSuggestion } from './mock-suggestion'
import type { OpenSheet } from './sheets/types'
import { OpenSheetCard } from './sheets/ui/open-sheet-card'
import { TodayPlan } from './today-plan'
import type { StartPageChoiceProps } from '@/features/exams/start-page-choice'
import type { TodayView } from './today-service'
import { examPath } from '@/features/exams/paths'

export function TodayPageContent({ sheet, startPage, today }: { sheet?: null | OpenSheet; startPage: Omit<StartPageChoiceProps, 'look'>; today: TodayView }) {
  const t = useTranslations('ExamArea.today')
  return (
    <ExamPageFrame intro={<DaysLeft today={today} />} title={t('title')}>
      {sheet ? <OpenSheetCard sheet={sheet} /> : null}
      {today.mock ? <MockSuggestion /> : null}
      <TodayPlan today={today} />
      <ExamProfileForm profile={today.profile} startPage={startPage} weeklyEmail={today.weeklyEmail} />
      <p>
        <Link className="font-semibold text-brand-700 underline underline-offset-4 dark:text-brand-300" href={examPath('dtz-b1', 'day')}>{t('dayLink')}</Link>
      </p>
    </ExamPageFrame>
  )
}

function DaysLeft({ today: { daysLeft, profile } }: { today: TodayView }) {
  const t = useTranslations('ExamArea.today')
  const format = useFormatter()
  if (daysLeft === null || profile.examDate === null) return <p>{t('noDate')}</p>
  if (daysLeft < 0) {
    const date = format.dateTime(new Date(`${profile.examDate}T00:00:00.000Z`), { dateStyle: 'long', timeZone: 'UTC' })
    return <p>{t('examOver', { date })}</p>
  }
  return <p className="text-lg font-semibold text-foreground">{daysLeft === 0 ? t('examToday') : t('daysLeft', { days: daysLeft })}</p>
}
