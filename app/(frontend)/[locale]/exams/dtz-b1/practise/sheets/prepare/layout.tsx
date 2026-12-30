import type { ReactNode } from 'react'

import { requirePreparer } from '@/features/exam-area/sheets/preparer.server'

/** Only an admin with the DTZ gets past it, before the loading state (#261). */
export default async function PrepareGate({ children }: { children: ReactNode }) {
  await requirePreparer()
  return children
}
