'use client'

import { useFormatter, useTranslations } from 'next-intl'
import { useOptimistic, useState, useTransition } from 'react'

import { buttonStyles, Card } from '@/components/ui'
import { examParts } from '@/features/exam/parts'
import { Link } from '@/features/i18n/navigation'
import { ShadowingLink } from '@/features/shadowing/shadowing-link'
import { isSessionEnded } from '@/lib/private-installation/session-ended'
import { cn } from '@/lib/cn'
import { SITE_TIME_ZONE } from './days'
import { withOrigin } from './origin'
import type { DayBasis, PlanKind } from './plan'
import { setShortDay, tickPlanEntry } from './today-actions'
import type { TodayView } from './today-service'

const checkbox = 'size-6 shrink-0 accent-brand-700 dark:accent-brand-300'

/** The plan of the day, to tick off. What is tapped shows at once and is taken back if it could not be kept. */
export function TodayPlan({ today }: { today: TodayView }) {
  const t = useTranslations('ExamArea.today')
  const [entries, showTick] = useOptimistic(today.entries, (current, change: { kind: PlanKind; ticked: boolean }) =>
    current.map((entry) => (entry.kind === change.kind ? { ...entry, ticked: change.ticked } : entry)),
  )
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

  const next = entries.find(({ ticked }) => !ticked)
  const planned = entries.reduce((sum, { minutes }) => sum + minutes, 0)
  return (
    <section aria-labelledby="plan-title" className="space-y-3">
      {/* On top, so that the way on is one tap (#170); it follows the ticks as they are made. */}
      {next ? (
        <EntryLink className={cn(buttonStyles({ size: 'lg' }), 'w-full justify-center text-center')} href={next.href} kind={next.kind}>
          {t('continue', { entry: entryName(t, next.kind, today.basis) })}
        </EntryLink>
      ) : null}
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="font-display text-2xl font-semibold text-foreground" id="plan-title">{t('planTitle')}</h2>
        {entries.length > 0 ? <p className="text-sm text-muted">{t('planTime', { minutes: today.minutes, planned })}</p> : null}
      </div>

      {entries.length > 0 ? (
        <Card>
          <ul aria-labelledby="plan-title" className="divide-y divide-border">
            {entries.map(({ href, kind, minutes, ticked }) => {
              const name = entryName(t, kind, today.basis)
              return (
                <li className="flex items-center gap-1 pr-4" key={kind}>
                  <label className="grid size-14 shrink-0 cursor-pointer place-items-center">
                    <span className="sr-only">{t('tick', { entry: name })}</span>
                    <input
                      checked={ticked}
                      className={checkbox}
                      onChange={() => change(() => showTick({ kind, ticked: !ticked }), () => tickPlanEntry(today.day, kind, !ticked))}
                      type="checkbox"
                    />
                  </label>
                  <div className="min-w-0 flex-1 py-3">
                    <EntryLink className={cn('break-words text-lg font-semibold underline underline-offset-4', ticked ? 'text-muted' : 'text-foreground')} href={href} kind={kind}>
                      {name}
                    </EntryLink>
                    {kind === 'review' ? <p className="text-sm text-muted"><Cards today={today} /></p> : null}
                  </div>
                  <span className="shrink-0 text-sm tabular-nums text-muted">{t('entryMinutes', { minutes })}</span>
                </li>
              )
            })}
          </ul>
        </Card>
      ) : (
        <p>{t('nothing')}</p>
      )}

      {today.leftOut.length > 0 ? (
        <div className="text-sm text-muted">
          <p id="left-out-title">{t('withMore')}</p>
          <ul aria-labelledby="left-out-title" className="list-disc pl-5">
            {today.leftOut.map(({ kind, minutes }) => (
              <li key={kind}>{t('needs', { entry: entryName(t, kind, today.basis), minutes })}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {entries.length > 0 && entries.every(({ ticked }) => ticked) ? <p className="font-semibold text-success" role="status">{t('allDone')}</p> : null}
      {failed ? <p className="text-error dark:text-accent-300" role="alert">{t('changeFailed')}</p> : null}

      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input
          checked={shortDay}
          className={checkbox}
          onChange={() => change(() => showShortDay(!shortDay), () => setShortDay(today.day, !shortDay))}
          type="checkbox"
        />
        <span>
          <span className="block font-semibold text-foreground">{t('shortDay')}</span>
          <span className="block text-sm text-muted">{t('shortDayHint')}</span>
        </span>
      </label>
      <p className="text-sm text-muted">{t('noCatchUp')}</p>
    </section>
  )
}

/** How many cards the day has, and where there are none right now, when the next ones come: the review would only say "nothing". */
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
function EntryLink({ children, className, href, kind }: { children: string; className: string; href: string; kind: PlanKind }) {
  if (kind === 'shadowing') return <ShadowingLink className={className} from="exam">{children}</ShadowingLink>
  // These three pages are the site's, and open inside the exam frame from here (#170).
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
