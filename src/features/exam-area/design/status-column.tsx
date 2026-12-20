import { ChevronRight } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'

import { Card, ProgressRing } from '@/components/ds'
import { Link } from '@/features/i18n/navigation'
import type { AreaReadiness } from '../readiness/readiness'
import type { TodayView } from '../today-service'
import { SetDateButton } from './settings-context'
import { ReadinessMeters } from './readiness-meters'
import type { WeekDay } from './week'
import { WeekChart } from './week-chart'

/** The minutes of the entries ticked off: what the plan counts as practised today. */
export const minutesDone = ({ entries }: Pick<TodayView, 'entries'>) => entries.filter(({ ticked }) => ticked).reduce((sum, { minutes }) => sum + minutes, 0)

/** The minutes of all entries of the plan: what the old page calls the time of the plan. */
export const minutesPlanned = ({ entries }: Pick<TodayView, 'entries'>) => entries.reduce((sum, { minutes }) => sum + minutes, 0)

/** The count-down as a line: where the exam is, today, over or without a date. */
export function ExamCountdown({ today: { daysLeft, profile } }: { today: TodayView }) {
  const t = useTranslations('ExamArea.today')
  const format = useFormatter()
  if (daysLeft === null || profile.examDate === null) return <p>{t('noDate')}</p>
  if (daysLeft < 0) return <p>{t('examOver', { date: format.dateTime(new Date(`${profile.examDate}T00:00:00.000Z`), { dateStyle: 'long', timeZone: 'UTC' }) })}</p>
  return <p className="ds-t-title2">{daysLeft === 0 ? t('examToday') : t('daysLeft', { days: daysLeft })}</p>
}

/** The days to the exam, as a card: the numeral, where the exam is, or what to do without a date. */
export function DaysCard({ today }: { today: TodayView }) {
  const t = useTranslations('ExamHome.today')
  const format = useFormatter()
  const { daysLeft, profile } = today
  return (
    <Card className="ed-stack">
      {daysLeft !== null && daysLeft > 0 && profile.examDate ? (
        <>
          <p className="ed-big"><span className="ds-t-numeral">{daysLeft}</span><span>{t('daysUnit', { days: daysLeft })}</span></p>
          <p className="ds-t-meta">{t('examOn', { date: format.dateTime(new Date(`${profile.examDate}T00:00:00.000Z`), { dateStyle: 'full', timeZone: 'UTC' }) })}</p>
        </>
      ) : (
        <>
          <ExamCountdown today={today} />
          {profile.examDate === null ? <SetDateButton label={t('setDate')} /> : null}
        </>
      )}
    </Card>
  )
}

/** The minutes ticked today of the minutes planned, as a ring and numerals. */
export function MinutesCard({ today }: { today: TodayView }) {
  const t = useTranslations('ExamHome.today')
  const done = minutesDone(today)
  const planned = minutesPlanned(today)
  return (
    <Card className="ed-minutes">
      <ProgressRing label={t('ringLabel', { done, total: planned })} size={72} value={planned > 0 ? (done * 100) / planned : 0} />
      <p className="ed-minutes-num"><span className="ds-t-numeral">{done}</span><span className="ds-t-meta">{t('ringOf', { total: planned })}</span></p>
    </Card>
  )
}

/** The status column from 1280 px (#174): days to the exam, minutes today as a ring, readiness and the week. */
export function StatusColumn({ areas, today, week }: { areas: readonly AreaReadiness[]; today: TodayView; week: readonly WeekDay[] }) {
  const r = useTranslations('ExamArea.readiness')
  const t = useTranslations('ExamHome.today')
  return (
    <div className="ed-stack">
      <DaysCard today={today} />
      <MinutesCard today={today} />
      <Card aria-labelledby="ed-status-ready" className="ed-stack" role="region">
        <div className="ed-section-head">
          <h3 className="ds-t-title2" id="ed-status-ready">{r('title')}</h3>
          <Link className="ed-quiet-link" href="/exam/results">{t('readinessDetails')}<ChevronRight aria-hidden="true" className="ds-icon" /></Link>
        </div>
        <ReadinessMeters areas={areas} />
      </Card>
      <Card><WeekChart week={week} /></Card>
    </div>
  )
}
