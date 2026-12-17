'use client'

import { useEffect, useRef } from 'react'

/** The session's shortcuts, as the buttons show them. The digits are the speeds, in their order. */
export const sessionKeys = {
  loop: 'L',
  next: 'N',
  record: 'M',
  replay: 'R',
  skip: 'S',
  speeds: ['1', '2', '3'],
  translation: 'T',
} as const

/** Whether the keys belong to what has the focus: a field the learner types in. */
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'))

/** The key pressed, as a Latin letter or digit: by its place on the keyboard where the layout writes others (Bangla). */
function keyOf({ code, key }: KeyboardEvent): string {
  if (/^[a-z0-9]$/i.test(key)) return key.toUpperCase()
  return /^(?:Key([A-Z])|Digit([0-9]))$/.exec(code)?.slice(1).find(Boolean) ?? ''
}

/** Runs a shortcut's action wherever the focus is, except while the learner types, holds it down or means the browser. */
export function useSessionKeys(active: boolean, actions: Record<string, () => void>): void {
  const latest = useRef(actions)
  useEffect(() => {
    latest.current = actions
  })

  useEffect(() => {
    if (!active) return
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || event.defaultPrevented) return
      if (isTyping(event.target)) return
      const action = latest.current[keyOf(event)]
      if (!action) return
      event.preventDefault()
      action()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active])
}
