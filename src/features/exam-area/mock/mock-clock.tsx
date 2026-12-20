'use client'

import { Clock } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'

import { Button } from '@/components/ui'
import { clockOf } from '../item-tasks/clock'
import { sectionNames } from './names'
import type { MockSection } from './rules'

/** At how many minutes left the clock says so by itself. */
const TOLD = [5, 1]

/** What a screen reader hears of a section's clock: when asked, and by itself when 5 minutes and 1 minute are left. */
export function useTimeTelling(left: number) {
  const t = useTranslations('ExamMock')
  const [said, setSaid] = useState('')
  const [before, setBefore] = useState(left)
  if (before !== left) {
    const crossed = TOLD.find((minutes) => before > minutes * 60_000 && left <= minutes * 60_000 && left > 0)
    setBefore(left)
    if (crossed !== undefined) setSaid(t('minutesLeft', { minutes: crossed }))
  }
  const minutes = Math.floor(left / 60_000)
  const telling = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(telling.current), [])
  // The same words again change nothing a screen reader hears: emptied first, they are said again.
  const tell = (words: string) => {
    setSaid('')
    clearTimeout(telling.current)
    telling.current = setTimeout(() => setSaid(words), 50)
  }
  const askTime = () => tell(minutes > 0 ? t('minutesLeft', { minutes }) : t('lessThanAMinute'))
  return { askTime, said }
}

/**
 * The clock of a section of a mock exam (#151). It is in sight all the time; a screen reader hears it when the learner
 * asks, and by itself when 5 minutes and 1 minute are left, never every second.
 */
export function MockClock({ left, section, shown = true }: {
  left: number
  section: MockSection
  /** False where the page shows the time already, as the letter editor does: then only the question and its answer. */
  shown?: boolean
}) {
  const t = useTranslations('ExamMock')
  const { askTime, said } = useTimeTelling(left)

  return (
    <div className="flex items-center gap-2">
      <div aria-label={t('timeLeftIn', { section: sectionNames[section] })} hidden={!shown} className="rounded-lg border border-border-strong bg-surface px-2 text-2xl font-semibold tabular-nums text-foreground" role="timer">
        {clockOf(left)}
      </div>
      <Button aria-label={t('askTime')} onClick={askTime} size="md" variant="ghost">
        <Clock aria-hidden="true" size={18} />
      </Button>
      <p className="sr-only" role="status">{said}</p>
    </div>
  )
}

/** The time left of a section, counted down here from what the server said when the page was made. */
export function useCountdown(msLeft: number): number {
  const [now, setNow] = useState(() => Date.now())
  // Counted from when this figure came: a page fetched again brings a newer one, with the time gone already off it.
  const [from, setFrom] = useState(() => ({ at: now, msLeft }))
  if (from.msLeft !== msLeft) setFrom({ at: now, msLeft })
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  return Math.max(0, msLeft - Math.max(0, now - from.at))
}

