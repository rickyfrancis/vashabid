import 'server-only'

import type { ReactNode } from 'react'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { newDesign } from '@/features/design/rollout.server'
import { ExamHomeLook } from './home-loading'

/** The layout of Today, Practise and Results: the exam feature first, then the look their loading state takes. */
export async function ExamHomeGate({ children }: { children: ReactNode }) {
  const session = await requireFeature('exam')
  return <ExamHomeLook newLook={await newDesign('exam', session.user)}>{children}</ExamHomeLook>
}
