import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'

import { voiceSamplesPageOf } from '@/features/voice-samples/voice-samples.server'

/** Asks for the page before its loading state begins: anybody without one gets a 404 (#166). */
export default async function VoiceSamplesLayout({ children }: { children: ReactNode }) {
  if (!(await voiceSamplesPageOf())) notFound()
  return children
}
