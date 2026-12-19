import type { ReactNode } from 'react'

/**
 * A local stand-in until the app frame of #172 is there, with its contract only. The player hides the app's navigation
 * itself and names the page in its own bar, so the stand-in shows nothing but what it is given.
 */
export function AppFrame({ children }: { children: ReactNode; title: string; statusColumn?: ReactNode; actions?: ReactNode; back?: ReactNode }) {
  return <>{children}</>
}
