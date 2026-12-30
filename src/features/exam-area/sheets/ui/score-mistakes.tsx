'use client'

import { useFormatter, useTranslations } from 'next-intl'
import { useId, useRef, useState } from 'react'

import { Button } from '@/components/ui'
import { setSheetLeftOut, setSheetReason } from '../actions'
import { countReasons, reasonKeys, reasonsFor, reasonsOfWrong, recounted, type Reason, type ReasonCount, type Reasons } from '../reasons'
import type { SheetView } from '../types'

type Finished = Extract<SheetView, { state: 'finished' }>

/**
 * What was tapped and is saved on the way. Every tap is shown at once; once the last tap of its kind is answered, what is
 * shown is what the server holds, so a save it did not take never stays on screen.
 */
function useTapped<T>() {
  /** What differs from the page as it came: tapped, or confirmed since. */
  const [shown, setShown] = useState<Record<string, T>>({})
  const [notKept, setNotKept] = useState<ReadonlySet<string>>(new Set())
  const held = useRef<Record<string, T>>({})
  const turns = useRef<Record<string, number>>({})
  const mark = (key: string, failed: boolean) => setNotKept((current) => new Set(failed ? [...current, key] : [...current].filter((each) => each !== key)))

  return {
    /** `before`: what the page came with. */
    async tap(key: string, value: T, before: T, save: Promise<boolean>) {
      const turn = (turns.current[key] ?? 0) + 1
      turns.current[key] = turn
      if (!(key in held.current)) held.current[key] = before
      setShown((current) => ({ ...current, [key]: value }))
      mark(key, false)
      const saved = await save.catch(() => false)
      if (saved) held.current[key] = value
      // A later tap of the same is still on its way: it says how this ends.
      if (turns.current[key] !== turn) return
      setShown((current) => ({ ...current, [key]: held.current[key]! }))
      if (!saved) mark(key, true)
    },
    forget() {
      held.current = {}
      setShown({})
      setNotKept(new Set())
    },
    notKept,
    shown,
  }
}

/** What the learner says about a finished sheet (#259): why each wrong answer was wrong, and whether it counts. */
export function useSaidAbout(view: Finished) {
  const picked = useTapped<null | Reason>()
  const left = useTapped<boolean>()
  const leftOut = left.shown.sheet ?? view.leftOut

  const all: Record<string, null | Reason> = { ...view.reasons, ...picked.shown }
  const reasons: Reasons = reasonsOfWrong(Object.fromEntries(Object.entries(all).filter((entry): entry is [string, Reason] => entry[1] !== null)), view.results)

  return {
    choose(number: number, reason: null | Reason) {
      void picked.tap(String(number), reason, view.reasons[number] ?? null, setSheetReason(view.id, number, reason))
    },
    /** Over all finished sheets that are not left out, this one as the page shows it. */
    counted: recounted(view.allReasons, view.leftOut ? {} : view.reasons, leftOut ? {} : reasons),
    /** After a correction the server's reasons are the ones: it may have dropped some. */
    forget: picked.forget,
    leave(next: boolean) {
      void left.tap('sheet', next, view.leftOut, setSheetLeftOut(view.id, next))
    },
    leftOut,
    leftOutNotKept: left.notKept.has('sheet'),
    notKept: (number: number) => picked.notKept.has(String(number)),
    reasons,
  }
}

/** Said where the tap was that the server did not take. */
export function NotKept() {
  const t = useTranslations('ExamSheets.score')
  return <p className="pt-1 text-sm font-semibold text-error dark:text-accent-300" role="alert">{t('notKept')}</p>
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
export function ReasonTable({ all, sheet }: { all: ReasonCount[]; sheet: Reasons }) {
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
