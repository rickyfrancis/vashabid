'use client'

import { useState } from 'react'

import { Button } from '@/components/ui'
import { problemOf, RequestProblem, type Problem } from './request-problem'
import type { WritingView } from './types'

/** A button that changes what is on the server and shows what it is like then. */
export function ActionButton<View = null | WritingView>({ children, onAct, onView, variant }: {
  children: string
  onAct: () => Promise<View>
  onView: (view: View) => void
  variant?: 'secondary'
}) {
  const [state, setState] = useState<'busy' | 'idle' | Problem>('idle')
  async function act() {
    setState('busy')
    try {
      onView(await onAct())
      setState('idle')
    } catch (error) {
      setState(problemOf(error))
    }
  }
  return (
    <>
      <Button className="w-full" disabled={state === 'busy'} onClick={act} size="lg" variant={variant}>{children}</Button>
      {state === 'idle' || state === 'busy' ? null : <RequestProblem problem={state} />}
    </>
  )
}
