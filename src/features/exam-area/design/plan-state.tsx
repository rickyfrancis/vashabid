'use client'

import { createContext, type ReactNode, useContext, useOptimistic } from 'react'

import type { PlanKind } from '../plan'
import type { TodayView } from '../today-service'
import { WeekChart } from './week-chart'
import { minutesDone, type WeekDay } from './week'

type Tick = { kind: PlanKind; ticked: boolean }

const PlanState = createContext<null | { entries: TodayView['entries']; showTick: (tick: Tick) => void }>(null)

/**
 * Today's entries as they show: a tick at once, before it is stored. The plan's rows, the minutes ring and the week
 * chart all read them here, so they never disagree (#184).
 */
export function PlanStateScope({ children, today }: { children: ReactNode; today: Pick<TodayView, 'entries'> }) {
  const [entries, showTick] = useOptimistic(today.entries, (current, change: Tick) =>
    current.map((entry) => (entry.kind === change.kind ? { ...entry, ticked: change.ticked } : entry)),
  )
  return <PlanState value={{ entries, showTick }}>{children}</PlanState>
}

export function usePlanState() {
  const state = useContext(PlanState)
  if (!state) throw new Error('No plan to show here')
  return state
}

/** The entries as they show now; as stored where nothing holds them. */
export const useShownEntries = (today: Pick<TodayView, 'entries'>) => useContext(PlanState)?.entries ?? today.entries

/** The week chart of Today: the last day is what is ticked right now. */
export function TodayWeekChart({ today, week }: { today: Pick<TodayView, 'day' | 'entries'>; week: readonly WeekDay[] }) {
  const entries = useShownEntries(today)
  return <WeekChart week={week.map((each) => (each.day === today.day ? { ...each, minutes: minutesDone({ entries }) } : each))} />
}
