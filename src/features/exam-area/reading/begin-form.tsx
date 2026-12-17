'use client'

import { useActionState, type ReactNode } from 'react'

import { beginReading } from './actions'

/** One way to begin a reading task (#139); `failed` is what it says when that did not work. */
export function BeginForm({ children, failed, locale, task, way }: { children: ReactNode; failed: string; locale: string; task: number; way: string }) {
  const [state, begin, isPending] = useActionState(beginReading.bind(null, task, way, locale), null)
  return (
    <form action={begin} className="flex h-full flex-col justify-between gap-3">
      {children}
      {state && !isPending ? <p role="alert">{failed}</p> : null}
    </form>
  )
}
