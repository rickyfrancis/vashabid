'use client'

import { useTranslations } from 'next-intl'

import { PlayerTimer } from '@/components/player/timer'
import { clockOf } from '../item-tasks/clock'

/** The time left of a task under exam conditions; a screen reader hears of the last minute. */
export function TaskClock({ left }: { left: number }) {
  const t = useTranslations('ExamItems')
  return <PlayerTimer label={t('timeLeft')} said={left > 0 && left <= 60_000 ? t('lastMinute') : ''} time={clockOf(left)} />
}
