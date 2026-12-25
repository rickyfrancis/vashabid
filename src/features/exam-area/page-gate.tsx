import 'server-only'

import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'

import { requireExam } from '@/features/account-features/require-feature.server'
import type { Session } from '@/features/auth/types'
import type { ExamKey } from '@/features/exams/registry'

/**
 * The layout of an exam task's folder (#166): it asks whether there is the task before the folder's loading state
 * begins the answer, so that a missing one answers 404, not 200 with a not-found page.
 */
export function examPageGate<Key extends string>(exam: ExamKey, key: Key, found: (session: Session, id: string) => Promise<unknown>) {
  return async function ExamPageGate({ children, params }: { children: ReactNode; params: Promise<Record<Key, string>> }) {
    const session = await requireExam(exam)
    if (!(await found(session, (await params)[key]))) notFound()
    return children
  }
}

/** The same for a page whose lookup takes more than one part of its address. */
export function examPageGateOf<Params extends Record<string, string>>(exam: ExamKey, found: (session: Session, params: Params) => Promise<unknown>) {
  return async function ExamPageGate({ children, params }: { children: ReactNode; params: Promise<Params> }) {
    const session = await requireExam(exam)
    if (!(await found(session, await params))) notFound()
    return children
  }
}

/** The layout of an overview's folder (#166): only an account that may use the exam gets past it, before the loading state. */
export function examGate(exam: ExamKey) {
  return async function ExamGate({ children }: { children: ReactNode }) {
    await requireExam(exam)
    return children
  }
}
