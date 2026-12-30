'use client'

import { useLocale } from 'next-intl'
import { unstable_rethrow } from 'next/navigation'
import { startTransition, useActionState, useEffect } from 'react'

import { startSheet, type StartReply } from '../actions'

/**
 * Begins a sheet from the start page and goes to it. `result` is what the start was answered with where the page stays;
 * `isStarting` holds from the tap until the page is left.
 */
export function useBeginSheet() {
  const locale = useLocale()
  const [result, send, isPending] = useActionState(async (_: unknown, input: object) => {
    const reply = await startSheet(input, locale).catch((error: unknown): StartReply => {
      // The way to the new sheet arrives as a rejection too.
      unstable_rethrow(error)
      return { kind: 'failed' }
    })
    // A video's sheet is loaded as a page of its own, which may load the player (#257).
    if (reply.kind === 'video') window.location.assign(reply.href)
    return reply
  }, null)
  const isLeaving = result?.kind === 'video'

  // Shown again out of the browser's memory, the page would stand there starting, with its old lists.
  useEffect(() => {
    if (!isLeaving) return
    const shown = (event: PageTransitionEvent) => event.persisted && window.location.reload()
    window.addEventListener('pageshow', shown)
    return () => window.removeEventListener('pageshow', shown)
  }, [isLeaving])

  return { begin: (input: object) => startTransition(() => send(input)), isStarting: isPending || isLeaving, result }
}
