'use client'

import { useFormatter, useTranslations } from 'next-intl'
import { useLayoutEffect, useOptimistic, useRef, useState, useTransition } from 'react'

import { buttonClass, Switch } from '@/components/ds'
import { examParts } from '@/features/exam/parts'
import { Link } from '@/features/i18n/navigation'
import { ShadowingLink } from '@/features/shadowing/shadowing-link'
import { isSessionEnded } from '@/lib/private-installation/session-ended'
import { cn } from '@/lib/cn'
import { SITE_TIME_ZONE } from '../days'
import { withOrigin } from '../origin'
import type { DayBasis, PlanKind } from '../plan'
import { setShortDay, tickPlanEntry } from '../today-actions'
import type { TodayView } from '../today-service'
import { areaClass, areaOfKind } from './areas'
import { usePlanState } from './plan-state'

/**
 * Today's plan (#174) to tick off, in the new design: what is left on top, what is ticked under "Done today". Each
 * change shows at once and is taken back if it could not be kept; the tick stays a manual override (untick and tick).
 */
export function PlanList({ offerNext, today }: {
  /** Whether to lead on to the first entry not ticked (#170): not where an unfinished task is offered instead. */
  offerNext: boolean
  today: TodayView
}) {
  const t = useTranslations('ExamArea.today')
  const h = useTranslations('ExamHome.today')
  const { entries, showTick } = usePlanState()
  const [shortDay, showShortDay] = useOptimistic(today.shortDay)
  const [failed, setFailed] = useState(false)
  const [, startTransition] = useTransition()

  const change = (show: () => void, save: () => Promise<void>) =>
    startTransition(async () => {
      show()
      setFailed(false)
      try {
        await save()
      } catch (error) {
        // The page around this offers signing in again.
        if (isSessionEnded(error)) throw error
        setFailed(true)
      }
    })

  // A tick moves its row to the other list, which makes a new checkbox: the keyboard stays on it, unless it went elsewhere.
  const moved = useRef<null | PlanKind>(null)
  useLayoutEffect(() => {
    const kind = moved.current
    if (!kind) return
    // Once: a later change of the plan must not take the keyboard back.
    moved.current = null
    if (document.activeElement === document.body) document.getElementById(`ed-tick-${kind}`)?.focus({ preventScroll: true })
  }, [entries])

  const left = entries.filter(({ ticked }) => !ticked)
  const done = entries.filter(({ ticked }) => ticked)
  const next = offerNext ? left[0] : undefined
  const minutesLeft = left.reduce((sum, { minutes }) => sum + minutes, 0)
  const row = ({ href, kind, minutes, ticked }: TodayView['entries'][number]) => {
    const name = entryName(t, kind, today.basis)
    return (
      <li className={cn('ds-list-item ed-plan-row', areaClass(areaOfKind(kind)), ticked && 'ed-plan-done')} key={kind}>
        <label className="ed-plan-tick">
          <span className="ds-sr-only">{t('tick', { entry: name })}</span>
          <input
            checked={ticked}
            id={`ed-tick-${kind}`}
            onChange={(event) => {
              moved.current = document.activeElement === event.currentTarget ? kind : null
              change(() => showTick({ kind, ticked: !ticked }), () => tickPlanEntry(today.day, kind, !ticked))
            }}
            type="checkbox"
          />
        </label>
        <EntryLink className="ed-plan-link" href={href} kind={kind}>
          <span className="ds-row-title">{name}</span>
          {kind === 'review' ? <span className="ds-row-description"><Cards today={today} /></span> : null}
        </EntryLink>
        <span className="ed-plan-min">{t('entryMinutes', { minutes })}</span>
      </li>
    )
  }

  return (
    <section aria-labelledby="ed-plan-title" className="ed-stack">
      {next ? (
        <EntryLink className={buttonClass({ block: true, size: 'lg' })} href={next.href} kind={next.kind}>
          {t('continue', { entry: entryName(t, next.kind, today.basis) })}
        </EntryLink>
      ) : null}
      <div className="ed-section-head">
        <h2 className="ds-t-section" id="ed-plan-title">{h('planTitle')}</h2>
        {entries.length > 0 ? <p className="ds-t-meta">{h('minutesLeft', { minutes: minutesLeft })}</p> : null}
      </div>
      {left.length > 0 ? <ul aria-labelledby="ed-plan-title" className="ds-list">{left.map(row)}</ul> : entries.length === 0 ? <p>{t('nothing')}</p> : null}

      {entries.length > 0 && left.length === 0 ? <p className="ed-ok" role="status">{t('allDone')}</p> : null}
      {failed ? <p className="ed-note" role="alert">{t('changeFailed')}</p> : null}

      {done.length > 0 ? (
        <>
          <h3 className="ds-t-meta" id="ed-done-title">{h('doneTitle')}</h3>
          <ul aria-labelledby="ed-done-title" className="ds-list">{done.map(row)}</ul>
        </>
      ) : null}

      {today.leftOut.length > 0 ? (
        <div className="ed-note">
          <p id="ed-left-out-title">{t('withMore')}</p>
          <ul aria-labelledby="ed-left-out-title">
            {today.leftOut.map(({ kind, minutes }) => <li key={kind}>{t('needs', { entry: entryName(t, kind, today.basis), minutes })}</li>)}
          </ul>
        </div>
      ) : null}

      <Switch checked={shortDay} label={t('shortDay')} onCheckedChange={(on) => change(() => showShortDay(on), () => setShortDay(today.day, on))} />
      <p className="ed-note">{t('shortDayHint')}. {t('noCatchUp')}</p>
    </section>
  )
}

/** How many cards the day has, and where there are none right now, when the next ones come. */
function Cards({ today: { basis, nextCards } }: { today: TodayView }) {
  const t = useTranslations('ExamArea.today')
  const format = useFormatter()
  const count = basis.cards
  if (nextCards === 'now') return t('cards', { count })
  if (nextCards === null) return t('cardsNoneLeft', { count })
  const time = format.dateTime(new Date(nextCards), { hour: '2-digit', hourCycle: 'h23', minute: '2-digit', timeZone: SITE_TIME_ZONE })
  return t('cardsFrom', { count, time })
}

/** Shadowing is a page to load, not to go to within the site: only then may it ask for the microphone. */
function EntryLink({ children, className, href, kind }: { children: React.ReactNode; className: string; href: string; kind: PlanKind }) {
  if (kind === 'shadowing') return <ShadowingLink className={className} from="exam">{children}</ShadowingLink>
  // These pages are the site's, and open inside the exam frame from here (#170).
  const inFrame = kind === 'review' || kind === 'grammar'
  // "Leben in Deutschland" is an exam of its own, which leads back to Today by this (#216).
  return <Link className={className} href={inFrame ? withOrigin(href) : kind === 'lid' ? withOrigin(href, 'today') : href}>{children}</Link>
}

function entryName(t: ReturnType<typeof useTranslations<'ExamArea.today'>>, kind: PlanKind, { grammar, hoeren, lesen, speaking }: DayBasis): string {
  if (kind === 'grammar') return t('entries.grammar', { name: grammar?.name ?? '' })
  if (kind === 'hoeren') return t('entries.hoeren', { part: hoeren ? examParts[hoeren.part].label : '' })
  if (kind === 'lesen') return t('entries.lesen', { part: lesen ? examParts[lesen.part].label : '' })
  if (kind === 'speaking') return t('entries.speaking', { part: speaking ? examParts[speaking.part].label : '' })
  return t(`entries.${kind}`)
}
