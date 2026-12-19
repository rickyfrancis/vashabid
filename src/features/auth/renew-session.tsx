'use client'

import { useEffect } from 'react'

/**
 * Asks once for the session to go on, on a page whose token is a day old (#166). A failure changes nothing: the next
 * page asks again.
 */
export function RenewSession({ locale }: { locale: string }) {
  useEffect(() => {
    void fetch(`/${locale}/session`, { body: '{}', headers: { 'Content-Type': 'application/json' }, method: 'POST' }).catch(() => {})
  }, [locale])
  return null
}
