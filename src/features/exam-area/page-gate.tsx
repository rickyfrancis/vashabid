import 'server-only'

import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'

import { requireFeature } from '@/features/account-features/require-feature.server'
import type { Session } from '@/features/auth/types'

/**
 * The layout of an exam task's folder (#166): it asks whether there is the task before the folder's loading state
 * begins the answer, so that a missing one answers 404, not 200 with a not-found page.
 */
export function examPageGate<Key extends string>(key: Key, found: (session: Session, id: string) => Promise<unknown>) {
  return async function ExamPageGate({ children, params }: { children: ReactNode; params: Promise<Record<Key, string>> }) {
    const session = await requireFeature('exam')
    if (!(await found(session, (await params)[key]))) notFound()
    return children
  }
}

/** The same for a page whose lookup takes more than one part of its address. */
export function examPageGateOf<Params extends Record<string, string>>(found: (session: Session, params: Params) => Promise<unknown>) {
  return async function ExamPageGate({ children, params }: { children: ReactNode; params: Promise<Params> }) {
    const session = await requireFeature('exam')
    if (!(await found(session, await params))) notFound()
    return children
  }
}

/** The layout of an overview's folder (#166): only an account with the exam feature gets past it, before the loading state. */
export async function ExamFeatureGate({ children }: { children: ReactNode }) {
  await requireFeature('exam')
  return children
}
