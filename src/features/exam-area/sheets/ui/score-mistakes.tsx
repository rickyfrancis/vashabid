'use client'

import { useFormatter, useTranslations } from 'next-intl'
import { useId, useState } from 'react'

import { Button } from '@/components/ui'
import { setSheetLeftOut, setSheetReason } from '../actions'
import { countReasons, reasonKeys, reasonsFor, reasonsOfWrong, recounted, type Reason, type ReasonCount, type Reasons } from '../reasons'
import type { SheetView } from '../types'

type Finished = Extract<SheetView, { state: 'finished' }>

/**
 * What the learner says about a finished sheet (#259): why each wrong answer was wrong, and whether it counts. Every tap
 * is shown at once and saved; one the server did not take goes back to what is kept.
 */
export function useSaidAbout(view: Finished) {
  /** What was tapped on this page; null for a reason taken back. */
  const [picked, setPicked] = useState<Record<string, null | Reason>>({})
  const [leftOut, setLeftOut] = useState(view.leftOut)
  const [notKept, setNotKept] = useState(false)

  const all: Record<string, null | Reason> = { ...view.reasons, ...picked }
  const reasons: Reasons = reasonsOfWrong(Object.fromEntries(Object.entries(all).filter((entry): entry is [string, Reason] => entry[1] !== null)), view.results)

  async function send(save: Promise<boolean>, takeBack: () => void) {
    setNotKept(false)
    if (await save.catch(() => false)) return
    takeBack()
    setNotKept(true)
  }

  return {
    choose(number: number, reason: null | Reason) {
      const before = all[number] ?? null
      setPicked((current) => ({ ...current, [number]: reason }))
      void send(setSheetReason(view.id, number, reason), () => setPicked((current) => ({ ...current, [number]: before })))
    },
    /** Over all finished sheets that are not left out, this one as the page shows it. */
    counted: recounted(view.allReasons, view.leftOut ? {} : view.reasons, leftOut ? {} : reasons),
    /** After a correction the server's reasons are the ones: it may have dropped some. */
    forget: () => setPicked({}),
    leave(next: boolean) {
      setLeftOut(next)
      void send(setSheetLeftOut(view.id, next), () => setLeftOut(!next))
    },
    leftOut,
    notKept,
    reasons,
  }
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
