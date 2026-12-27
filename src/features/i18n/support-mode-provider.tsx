'use client'

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react'
import {
  serializeSupportModeCookie,
  type SupportMode,
} from './support-mode'

type SupportModeContextValue = {
  supportMode: SupportMode
  setSupportMode: (mode: SupportMode) => void
}

const SupportModeContext = createContext<SupportModeContextValue | null>(null)

/**
 * Holds the current support mode for the tree below it.
 *
 * `persist` is supplied only when somebody is signed in: the cookie is written
 * either way, so the choice survives a sign-out and keeps working for anonymous
 * visitors, while a learner's account also remembers it on their next device.
 * The write is fire-and-forget because the UI has already switched — a failed
 * save should not roll the interface back under the reader.
 *
 * `fetchAgain` reloads the page's data when an English reader switches: a page
 * may leave Bangla out for them (#43).
 */
export function SupportModeProvider({
  children,
  fetchAgain,
  initialMode,
  persist,
}: {
  children: React.ReactNode
  fetchAgain?: () => void
  initialMode: SupportMode
  persist?: (mode: SupportMode) => Promise<void>
}) {
  const [supportMode, setSupportModeState] = useState(initialMode)
  // A mode the server resolves anew (after onboarding) replaces the one held here.
  const [resolvedMode, setResolvedMode] = useState(initialMode)
  if (resolvedMode !== initialMode) {
    setResolvedMode(initialMode)
    setSupportModeState(initialMode)
  }

  const setSupportMode = useCallback(
    (mode: SupportMode) => {
      setSupportModeState(mode)
      document.cookie = serializeSupportModeCookie(
        mode,
        window.location.protocol === 'https:',
      )

      // A failed save, also one after the session has ended, leaves the mode here and in the cookie.
      const saved = Promise.resolve(persist?.(mode)).catch(() => {})
      // Only once the account has it: the server reads the account's mode before the cookie.
      if (supportMode === 'en' && mode !== 'en' && fetchAgain) void saved.then(fetchAgain)
    },
    [fetchAgain, persist, supportMode],
  )

  const value = useMemo(
    () => ({ supportMode, setSupportMode }),
    [setSupportMode, supportMode],
  )

  return (
    <SupportModeContext.Provider value={value}>
      {children}
    </SupportModeContext.Provider>
  )
}

export function useSupportMode(): SupportModeContextValue {
  const context = useContext(SupportModeContext)

  if (!context) {
    throw new Error('useSupportMode must be used within SupportModeProvider')
  }

  return context
}
