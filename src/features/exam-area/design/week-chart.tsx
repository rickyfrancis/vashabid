import { useFormatter, useTranslations } from 'next-intl'
import { useId } from 'react'

import type { WeekDay } from './week'

/** The minutes practised on the last seven days (#174): bars for the eye, the minutes of each day in words for a screen reader. */
export function WeekChart({ week }: { week: readonly WeekDay[] }) {
  const t = useTranslations('ExamHome.today')
  const format = useFormatter()
  const titleId = useId()
  const most = Math.max(1, ...week.map(({ minutes }) => minutes))
  const total = week.reduce((sum, { minutes }) => sum + minutes, 0)
  return (
    <div className="ed-stack">
      <div className="ed-section-head">
        <h3 className="ds-t-title2" id={titleId}>{t('weekTitle')}</h3>
        <p className="ds-t-meta">{t('weekTotal', { minutes: total })}</p>
      </div>
      <ol aria-labelledby={titleId} className="ed-week">
        {week.map(({ day, minutes }) => {
          const date = new Date(`${day}T00:00:00.000Z`)
          return (
            <li key={day}>
              <span aria-hidden="true" className="ed-week-bar" data-on={minutes > 0 || undefined} style={{ height: `${Math.max(4, (minutes * 100) / most)}%` }} />
              <span aria-hidden="true" className="ed-week-day">{format.dateTime(date, { timeZone: 'UTC', weekday: 'narrow' })}</span>
              <span className="ds-sr-only">{format.dateTime(date, { timeZone: 'UTC', weekday: 'long' })}: {t('dayMinutes', { minutes })}</span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
