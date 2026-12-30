'use client'

import { useFormatter, useTranslations } from 'next-intl'
import { useEffect, useId, useRef, useState } from 'react'

import { Button } from '@/components/ui'
import { useRouter } from '@/features/i18n/navigation'
import { useOnline } from '@/features/installable-app/app-runtime'
import { setSheetLeftOut, setSheetReason } from '../actions'
import { countReasons, reasonKeys, reasonsFor, reasonsOfWrong, recounted, type Reason, type ReasonCount, type Reasons } from '../reasons'
import type { SheetView } from '../types'

type Finished = Extract<SheetView, { state: 'finished' }>

/** How a tap that did not end well ended: the server said no, or its answer never came. */
type Unsaved = 'refused' | 'unknown'

const without = <T,>(all: Record<string, T>, key: string): Record<string, T> => Object.fromEntries(Object.entries(all).filter(([each]) => each !== key))

/**
 * What was tapped and is saved on the way, to lay over the page as it came. Every tap is shown at once; once the last tap
 * of its kind is answered, what is shown is what the server said it holds. A page that comes anew holds that itself, so
 * only the taps still on their way stay over it. `onLost`: a save's answer never came.
 */
function useTapped<T>(view: Finished, onLost: () => void) {
  const [taps, setTaps] = useState<{ confirmed: Record<string, T>; pending: Record<string, T>; view: Finished }>({ confirmed: {}, pending: {}, view })
  const [unsaved, setUnsaved] = useState<Record<string, Unsaved>>({})
  const turns = useRef<Record<string, number>>({})
  if (taps.view !== view) setTaps({ ...taps, confirmed: {}, view })

  return {
    async tap(key: string, value: T, save: Promise<boolean>) {
      const turn = (turns.current[key] ?? 0) + 1
      turns.current[key] = turn
      setTaps((current) => ({ ...current, pending: { ...current.pending, [key]: value } }))
      setUnsaved((current) => without(current, key))
      const end = await save.then((kept) => (kept ? 'kept' : 'refused'), () => 'unknown' as const)
      if (end === 'unknown') onLost()
      // A later tap of the same is still on its way: it says how this ends.
      const isLast = turns.current[key] === turn
      setTaps((current) => ({
        ...current,
        confirmed: end === 'kept' ? { ...current.confirmed, [key]: value } : current.confirmed,
        pending: isLast ? without(current.pending, key) : current.pending,
      }))
      if (isLast && end !== 'kept') setUnsaved((current) => ({ ...current, [key]: end as Unsaved }))
    },
    /** What differs from the page. */
    shown: { ...taps.confirmed, ...taps.pending },
    unsaved,
    /** Takes back what was said about saves that did not end well. */
    unsay: () => setUnsaved({}),
  }
}

/**
 * Loads the page anew each time `again` is called, so that it shows what the server holds. Only with a connection: without
 * one Next would leave the page for the browser's own, so this waits until there is one.
 */
function useLoadAnew() {
  const router = useRouter()
  const online = useOnline()
  const [asked, setAsked] = useState(0)
  const done = useRef(0)
  useEffect(() => {
    if (!online || done.current === asked) return
    done.current = asked
    router.refresh()
  }, [asked, online, router])
  return () => setAsked((count) => count + 1)
}

/** What the learner says about a finished sheet (#259): why each wrong answer was wrong, and whether it counts. */
export function useSaidAbout(view: Finished) {
  const loadAnew = useLoadAnew()
  const picked = useTapped<null | Reason>(view, loadAnew)
  const left = useTapped<boolean>(view, loadAnew)
  const leftOut = left.shown.sheet ?? view.leftOut

  const all: Record<string, null | Reason> = { ...view.reasons, ...picked.shown }
  const reasons: Reasons = reasonsOfWrong(Object.fromEntries(Object.entries(all).filter((entry): entry is [string, Reason] => entry[1] !== null)), view.results)

  return {
    choose(number: number, reason: null | Reason) {
      void picked.tap(String(number), reason, setSheetReason(view.id, number, reason))
    },
    /** Over all finished sheets that are not left out, this one as the page shows it. */
    counted: recounted(view.allReasons, view.leftOut ? {} : view.reasons, leftOut ? {} : reasons),
    /** After a correction, what was said about earlier saves is over. */
    forget: picked.unsay,
    leave(next: boolean) {
      void left.tap('sheet', next, setSheetLeftOut(view.id, next))
    },
    leftOut,
    leftOutUnsaved: left.unsaved.sheet,
    reasons,
    unsaved: (number: number) => picked.unsaved[String(number)],
  }
}

/** Said where the tap was that was not saved, or may not have been. */
export function NotKept({ how }: { how: Unsaved }) {
  const t = useTranslations('ExamSheets.score')
  return <p className="pt-1 text-sm font-semibold text-error dark:text-accent-300" role="alert">{t(how === 'refused' ? 'notKept' : 'notSure')}</p>
}

/** The reasons of one wrong answer, one at most: a second tap takes it back. */
export function ReasonChips({ chosen, number, onChoose }: { chosen: null | Reason; number: number; onChoose: (reason: null | Reason) => void }) {
  const t = useTranslations('ExamSheets.score')
  return (
    <div aria-label={t('why', { number })} className="flex flex-wrap gap-2 pt-2" role="group">
      {reasonsFor(number).map((reason) => (
        <button aria-pressed={chosen === reason} className="as-chip" key={reason} onClick={() => onChoose(chosen === reason ? null : reason)} type="button">
          {t(`reasons.${reason}`)}
        </button>
      ))}
    </div>
  )
}

/** How often each reason came up, on this sheet and over all. Nothing before the first. */
export function ReasonTable({ all, leftOut, sheet }: { all: ReasonCount[]; leftOut: boolean; sheet: Reasons }) {
  const t = useTranslations('ExamSheets.score')
  const format = useFormatter()
  const titleId = useId()
  const own = countReasons([sheet])
  // Those of this sheet are among all, unless it is left out.
  const rows = reasonKeys.filter((reason) => [...all, ...own].some((each) => each.reason === reason))
  if (rows.length === 0) return null
  const countOf = (counts: ReasonCount[], reason: Reason) => format.number(counts.find((each) => each.reason === reason)?.count ?? 0)
  return (
    <div>
      <h3 className="font-semibold" id={titleId}>{t('reasonsTitle')}</h3>
      <table aria-labelledby={titleId} className="w-full text-left tabular-nums">
        <thead>
          <tr className="text-sm text-muted">
            <th className="font-normal" scope="col">{t('reason')}</th>
            <th className="pl-3 text-right font-normal" scope="col">{t('thisSheet')}</th>
            <th className="pl-3 text-right font-normal" scope="col">{t('allSheets')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((reason) => (
            <tr key={reason}>
              <th className="py-1 font-normal" scope="row">{t(`reasons.${reason}`)}</th>
              <td className="py-1 pl-3 text-right">{countOf(own, reason)}</td>
              <td className="py-1 pl-3 text-right">{countOf(all, reason)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {leftOut ? <p className="pt-1 text-sm text-muted">{t('leftOutColumn')}</p> : null}
    </div>
  )
}

/** Leaving a sheet out of what counts, and taking it back, with why one might. */
export function LeaveOut({ leftOut, onLeave }: { leftOut: boolean; onLeave: (leftOut: boolean) => void }) {
  const t = useTranslations('ExamSheets.score')
  return (
    <div className="space-y-2">
      {leftOut ? null : <p className="text-sm text-muted">{t('leaveOutHint')}</p>}
      <Button onClick={() => onLeave(!leftOut)} variant="secondary">{t(leftOut ? 'countAgain' : 'leaveOut')}</Button>
    </div>
  )
}
