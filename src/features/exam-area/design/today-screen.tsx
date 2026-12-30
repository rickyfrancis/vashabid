import { ChevronRight } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { buttonClass, Card, SegmentedProgress } from '@/components/ds'
import { AppFrame } from '@/components/frame/app-frame'
import type { DesignPreferences } from '@/features/design/preferences'
import { examParts } from '@/features/exam/parts'
import { Link } from '@/features/i18n/navigation'
import type { AreaReadiness } from '../readiness/readiness'
import { partsSummary } from '../sheets/parts-summary'
import { SheetLink } from '../sheets/ui/sheet-link'
import type { TodayView } from '../today-service'
import { areaClass, AreaTile } from './areas'
import type { Continue } from './continue-card'
import { MockNote } from './mock-note'
import { PlanList } from './plan-list'
import { MinutesCard, PlanStateScope, TodayWeekChart } from './plan-state'
import { ReadinessMeters } from './readiness-meters'
import { SettingsScope } from './settings-context'
import type { StartPageChoiceProps } from '@/features/exams/start-page-choice'
import { SettingsSheet } from './settings-sheet'
import { DaysCard, StatusColumn } from './status-column'
import type { WeekDay } from './week'
import { examPath } from '@/features/exams/paths'

/**
 * Today in the new design (#174): the count-down and minutes, Continue on top where a task is unfinished, readiness per
 * area, today's plan and the next mock exam; on wide screens the status column. Every number is the old page's.
 */
export function TodayScreen({ continueTo, preferences, readiness, startPage, today, week }: {
  startPage: Omit<StartPageChoiceProps, 'look'>
  continueTo: Continue | null
  preferences: DesignPreferences
  readiness: readonly AreaReadiness[]
  today: TodayView
  week: readonly WeekDay[]
}) {
  const t = useTranslations('ExamHome.today')
  const r = useTranslations('ExamArea.readiness')
  const d = useTranslations('ExamArea.today')
  return (
    <SettingsScope>
      <PlanStateScope today={today}>
        <div className="ed-old-tokens">
          <AppFrame
            actions={<SettingsSheet preferences={preferences} profile={today.profile} startPage={startPage} weeklyEmail={today.weeklyEmail} />}
            statusColumn={<StatusColumn areas={readiness} today={today} week={week} />}
            statusLabel={t('statusLabel')}
            title={t('title')}
          >
            <div className="ed-xl-hidden ed-two"><DaysCard today={today} /><MinutesCard today={today} /></div>
            {continueTo ? <ContinueCard to={continueTo} /> : null}
            <section aria-labelledby="ed-ready-title" className="ed-stack ed-xl-hidden" role="region">
              <div className="ed-section-head">
                <h2 className="ds-t-section" id="ed-ready-title">{r('title')}</h2>
                <Link className="ed-quiet-link" href={examPath('dtz-b1', 'results')}>{t('readinessDetails')}<ChevronRight aria-hidden="true" className="ds-icon" /></Link>
              </div>
              <Card><ReadinessMeters areas={readiness} /></Card>
            </section>
            <PlanList offerNext={!continueTo} today={today} />
            {today.mock ? <MockNote /> : null}
            <div className="ed-xl-hidden"><Card><TodayWeekChart today={today} week={week} /></Card></div>
            <Link className="ed-quiet-link" href={examPath('dtz-b1', 'day')}>{d('dayLink')}<ChevronRight aria-hidden="true" className="ds-icon" /></Link>
          </AppFrame>
        </div>
      </PlanStateScope>
    </SettingsScope>
  )
}

function ContinueCard({ to: { answered, area, href, part, sheet, total } }: { to: Continue }) {
  const t = useTranslations('ExamHome.today')
  const p = useTranslations('ExamArea.practise')
  const s = useTranslations('ExamSheets.open')
  return (
    <Card aria-label={t('unfinished')} className={`ed-continue ${areaClass(area ?? 'neutral')}`} role="region">
      <div className="ed-continue-head">
        <AreaTile area={area ?? 'neutral'} />
        <div>
          <p className="ds-t-meta">{t('unfinished')}</p>
          <p className="ed-continue-title" lang={part ? 'de' : undefined}>{sheet ? sheet.name : part ? examParts[part].label : t('mockExam')}</p>
        </div>
      </div>
      {sheet ? <p lang="de">{partsSummary(sheet.parts, sheet.letter)}</p> : <p>{part ? t('continuePart', { part: p(`parts.${part}`) }) : t('continueMock')}</p>}
      {total > 0 ? (
        <>
          <SegmentedProgress done={answered} label={t('answered', { answered, total })} total={total} />
          <p className="ds-t-meta">{t('answered', { answered, total })}</p>
        </>
      ) : null}
      {sheet ? (
        <SheetLink className={buttonClass({ block: true, size: 'lg' })} href={href}>{s(sheet.handedIn ? 'check' : 'goOn')}</SheetLink>
      ) : (
        <Link className={buttonClass({ block: true, size: 'lg' })} href={href}>{t('continue')}</Link>
      )}
    </Card>
  )
}
