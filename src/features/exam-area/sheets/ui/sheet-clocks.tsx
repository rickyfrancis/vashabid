'use client'

import { useTranslations } from 'next-intl'
import { useCallback, useEffect, useState } from 'react'

import { Button } from '@/components/ui'
import { clockOf } from '../../item-tasks/clock'
import { clockedParts, clockMinutes, type ClockedPart } from '../clock'
import type { ClocksLeft } from '../types'
import { german } from './german'
import type { SheetPage } from './paper'

const FIVE_MINUTES = 5 * 60_000
const names: Record<ClockedPart, string> = { lesen: 'Lesen', schreiben: german.writing }

type Ends = Partial<Record<ClockedPart, null | number>>

const endsOf = (clocks: ClocksLeft | undefined, at: number): Ends =>
  Object.fromEntries(Object.entries(clocks ?? {}).map(([part, ms]) => [part, ms === null ? null : at + ms]))

/**
 * The clocks of a sheet as the page shows them, counted down here from what the server said last: `take` gets every
 * newer word of it.
 */
export function useSheetClocks(clocks: ClocksLeft | undefined) {
  const [state, setState] = useState(() => {
    const at = Date.now()
    return { ends: endsOf(clocks, at), now: at }
  })
  const take = useCallback((next: ClocksLeft | undefined) => {
    if (!next) return
    const at = Date.now()
    setState({ ends: endsOf(next, at), now: at })
  }, [])
  const isRunning = Object.values(state.ends).some((end) => end !== null && end > state.now)
  useEffect(() => {
    if (!isRunning) return
    const timer = setInterval(() => setState((current) => ({ ...current, now: Date.now() })), 500)
    return () => clearInterval(timer)
  }, [isRunning])

  const left: ClocksLeft = Object.fromEntries(Object.entries(state.ends).map(([part, end]) => [part, end === null ? null : Math.max(0, end - state.now)]))
  return { isOver: (part: ClockedPart) => left[part] === 0, left, take }
}

/** One part's clock: the way to start it, the time left, and at last that it is over. */
function Clock({ left, onBegin, part }: { left: null | number; onBegin: () => Promise<boolean>; part: ClockedPart }) {
  const t = useTranslations('ExamSheets.clock')
  const [state, setState] = useState<'busy' | 'failed' | 'idle'>('idle')
  // Five minutes are told once, as they are reached: a page that opens with less says nothing.
  const [before, setBefore] = useState(left)
  const [isShort, setIsShort] = useState(false)
  if (before !== left) {
    setBefore(left)
    if (before !== null && left !== null && before > FIVE_MINUTES && left <= FIVE_MINUTES) setIsShort(true)
  }
  const name = names[part]

  async function begin() {
    setState('busy')
    setState((await onBegin().catch(() => false)) ? 'idle' : 'failed')
  }

  return (
    <div>
      {left === null ? (
        <Button className="w-full" disabled={state === 'busy'} onClick={begin} variant="secondary">{t('start', { minutes: clockMinutes[part], part: name })}</Button>
      ) : left > 0 ? (
        <div className="as-clock">
          <span aria-hidden="true" lang="de">{name}</span>
          <div aria-label={t('left', { part: name })} className="text-2xl font-semibold tabular-nums" role="timer">{clockOf(left)}</div>
        </div>
      ) : null}
      {/* There before its words, so that they are told. */}
      <div role="status">
        {left === 0 ? <p className="font-semibold">{t(part === 'lesen' ? 'overLesen' : 'overSchreiben')}</p> : isShort ? <p className="sr-only">{t('fiveMinutes', { part: name })}</p> : null}
      </div>
      {state === 'failed' && left === null ? <p className="text-sm font-semibold text-error dark:text-accent-300" role="alert">{t('failed')}</p> : null}
    </div>
  )
}

/** `page`: the one in view, the only one whose clock can be started; a clock that runs stays on every page. */
export function SheetClocks({ left, onBegin, page }: { left: ClocksLeft; onBegin: (part: ClockedPart) => Promise<boolean>; page: SheetPage }) {
  const parts = clockedParts.filter((part) => left[part] !== undefined && (left[part] !== null || part === page))
  // Side by side, so that the dock of a phone leaves the sheet its room.
  return parts.length === 0 ? null : (
    <div className="as-clocks">
      {parts.map((part) => <Clock key={part} left={left[part] ?? null} onBegin={() => onBegin(part)} part={part} />)}
    </div>
  )
}
