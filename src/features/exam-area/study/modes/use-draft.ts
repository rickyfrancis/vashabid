'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'

import { clearDraft, emptyDraft, keepDraft, keyOf, readDraft, type Draft } from './draft'

/**
 * The draft of a study letter, held above the modes so that leaving Write does not lose it, and kept on the device
 * where the device allows. `kept` is false once the device refused a save: the text then holds only until the page is left.
 */
export function useDraft(account: number | string, letterKey: string) {
  const [held, setHeld] = useState<Draft | null>(null)
  const [kept, setKept] = useState(true)
  // Read from the device the first time it is asked for (on the server there is nothing to read).
  const draft = useMemo(() => held ?? readDraft(account, letterKey), [account, held, letterKey])

  const change = useCallback((next: Draft) => {
    setHeld(next)
    setKept(keepDraft(account, letterKey, next))
  }, [account, letterKey])
  const clear = useCallback(() => {
    clearDraft(account, letterKey)
    setHeld(emptyDraft())
    setKept(true)
  }, [account, letterKey])
  /** Reads the device again (when Write opens): another tab may have written since. A text the device would not keep is not replaced. */
  const reload = useCallback(() => {
    if (kept) setHeld(readDraft(account, letterKey))
  }, [account, kept, letterKey])
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === keyOf(account, letterKey)) reload()
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [account, letterKey, reload])
  return { change, clear, draft, kept, reload }
}
export type DraftStore = ReturnType<typeof useDraft>
