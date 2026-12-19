'use client'

import { createContext, type ReactNode, useContext, useState } from 'react'

import { Button } from '@/components/ds'

/** Closed, open, or open with the keyboard on the exam date. */
export type SettingsState = 'closed' | 'date' | 'open'

const Settings = createContext<null | [SettingsState, (state: SettingsState) => void]>(null)

/** Lets something on the page open the settings sheet of the header. */
export function SettingsScope({ children }: { children: ReactNode }) {
  return <Settings.Provider value={useState<SettingsState>('closed')}>{children}</Settings.Provider>
}

/** The page's settings state, or its own where no page shares it. */
export function useSettings() {
  const shared = useContext(Settings)
  const own = useState<SettingsState>('closed')
  return shared ?? own
}

export function SetDateButton({ label }: { label: string }) {
  const [, set] = useSettings()
  return <Button onClick={() => set('date')} variant="secondary">{label}</Button>
}
