'use client'

import { useEffect, useId, useRef, type ComponentProps, type ReactNode } from 'react'

import { Input } from '@/components/ui'

/** A field with its label, what to enter and what is wrong with it. */
export function FormField({ error, hint, label, ...input }: ComponentProps<'input'> & { error?: ReactNode; hint?: string; label: ReactNode }) {
  const id = useId()
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ')
  return (
    <div>
      <label className="mb-1 block text-sm font-semibold text-foreground" htmlFor={id}>{label}</label>
      <Input {...input} aria-describedby={described || undefined} aria-invalid={error ? true : undefined} id={id} />
      {hint ? <p className="mt-1 text-sm text-muted" id={`${id}-hint`}>{hint}</p> : null}
      {error ? <p className="mt-1 text-sm font-medium text-error dark:text-accent-300" id={`${id}-error`} role="alert">{error}</p> : null}
    </div>
  )
}

/** For a form: after each answer with mistakes (a new object every time) the first field with one has the focus. */
export function useFirstMistake(mistakes: null | object) {
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (mistakes) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [mistakes])
  return form
}
