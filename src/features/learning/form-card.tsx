'use client'

import { Check, X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'

import { Button, Input } from '@/components/ui'
import { MAX_ANSWER_LENGTH } from '@/features/grammar/exercises/grading'
import { Link } from '@/features/i18n/navigation'
import { MemoryHook } from '@/features/memory-hooks/memory-hook'
import { cn } from '@/lib/cn'
import type { CheckedForm } from './form-cards'
import type { PresentFormsCardView } from './review-view-model'

/** A form card the server has checked, with what was typed. */
export interface CheckedFormCard {
  forms: CheckedForm[]
  status: 'right' | 'wrong'
  typed: string[]
}

/** The persons a present-forms card asks, in the card's order. */
const persons = ['du', 'er/sie/es'] as const

/** The letters an English or Bangla keyboard lacks. */
const germanLetters = ['ä', 'ö', 'ü', 'ß'] as const

/** A card's English: its meanings apart from the terms within one, the same one once. */
const englishOf = (card: PresentFormsCardView) => [...new Set(card.meanings)].join('; ')

/**
 * ä, ö, ü and ß for one field: each writes at the field's cursor and leaves
 * the focus there. One tab stop (a toolbar): the arrow keys move along it.
 */
function GermanLetters({ field, label }: { field: RefObject<HTMLInputElement | null>; label: string }) {
  const [current, setCurrent] = useState(0)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])

  const write = (letter: string) => {
    const input = field.current
    if (!input) return
    const start = input.selectionStart ?? input.value.length
    const end = input.selectionEnd ?? start
    if (input.value.length - (end - start) < MAX_ANSWER_LENGTH) input.setRangeText(letter, start, end, 'end')
    input.focus()
  }

  const move = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (step === 0) return
    event.preventDefault()
    const next = (current + step + germanLetters.length) % germanLetters.length
    setCurrent(next)
    buttons.current[next]?.focus()
  }

  return (
    <div aria-label={label} className="mt-2 flex gap-2" onKeyDown={move} role="toolbar">
      {germanLetters.map((letter, index) => (
        <button
          className="size-10 rounded-lg border border-border-strong bg-surface text-lg font-semibold text-foreground transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          key={letter}
          lang="de"
          onClick={() => {
            setCurrent(index)
            write(letter)
          }}
          // The press must not take the focus, or a phone's keyboard closes.
          onMouseDown={(event) => event.preventDefault()}
          ref={(element) => {
            buttons.current[index] = element
          }}
          tabIndex={index === current ? 0 : -1}
          type="button"
        >
          {letter}
        </button>
      ))}
    </div>
  )
}

function FormField({ autoFocus = false, person }: { autoFocus?: boolean; person: (typeof persons)[number] }) {
  const t = useTranslations('Review')
  const id = useId()
  const field = useRef<HTMLInputElement>(null)

  // With the card, not after it: a late focus would take it back from where the learner has gone.
  useLayoutEffect(() => {
    if (autoFocus) field.current?.focus()
  }, [autoFocus])

  return (
    <div>
      <label className="mb-1 block text-sm font-semibold text-foreground" htmlFor={id} lang="de">
        {person}
      </label>
      <Input
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        id={id}
        lang="de"
        maxLength={MAX_ANSWER_LENGTH}
        name="form"
        ref={field}
        spellCheck={false}
        type="text"
      />
      <GermanLetters field={field} label={t('germanLetters', { person })} />
    </div>
  )
}

/** What a form card (#93) asks: the infinitive and its English. */
export function FormCardPrompt({ card }: { card: PresentFormsCardView }) {
  const t = useTranslations('Review')
  return (
    <>
      <p className="text-sm font-semibold text-muted">{t('askPresentForms')}</p>
      <p className="mt-3 font-display text-4xl font-semibold tracking-tight text-foreground" lang="de">
        {card.infinitive}
      </p>
      <p className="mt-2 text-lg leading-7 text-muted">{englishOf(card)}</p>
    </>
  )
}

/**
 * The two fields, checked together, empty ones too ("I don't know"). What is
 * typed stays in them while it is checked and when that fails.
 */
export function FormCardFields({ onCheck, pending }: { onCheck: (typed: string[]) => void; pending: boolean }) {
  const t = useTranslations('Review')
  return (
    <form
      className="mt-6"
      onSubmit={(event) => {
        event.preventDefault()
        onCheck(new FormData(event.currentTarget).getAll('form').map(String))
      }}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        {persons.map((person, index) => (
          <FormField autoFocus={index === 0} key={person} person={person} />
        ))}
      </div>
      <Button aria-disabled={pending} className="mt-6" size="lg" type="submit">
        {pending ? t('checkingForms') : t('checkForms')}
      </Button>
    </form>
  )
}

/** The checked forms: each right or not, with the form to learn, and the verb's English, memory hook (#86) and word page. */
export function FormCardAnswer({ card, checked }: { card: PresentFormsCardView; checked: CheckedFormCard }) {
  const t = useTranslations('Review')
  return (
    <section aria-label={t('answer')} className="mt-6 border-t border-border pt-6" data-testid="review-answer">
      <p className="font-semibold text-foreground">{t(checked.status === 'right' ? 'formsRight' : 'formsWrong')}</p>
      <dl className="mt-4 space-y-4">
        {checked.forms.map(({ accepted, right }, index) => {
          const typed = checked.typed[index]?.trim() ?? ''
          // The form the learner knew, or the usual one to learn; then the others that are right.
          const shown = right ? typed : accepted[0]
          const others = accepted.filter((form) => form !== shown)
          const Icon = right ? Check : X
          return (
            <div className="flex flex-wrap gap-x-3" key={persons[index]}>
              <dt className="min-w-24 pt-1 text-sm font-semibold text-muted" lang="de">
                {persons[index]}
              </dt>
              <dd>
                <p className="flex flex-wrap items-center gap-x-3">
                  <span className="text-xl font-semibold text-foreground" lang="de">
                    {shown}
                  </span>
                  <span className={cn('inline-flex items-center gap-1 text-sm font-semibold', right ? 'text-success' : 'text-error')}>
                    <Icon aria-hidden="true" size={16} />
                    {t(right ? 'formRight' : 'formWrong')}
                  </span>
                </p>
                {others.length > 0 ? (
                  <p className="text-sm text-muted">
                    {t.rich('formAlternatives', {
                      forms: others.join(', '),
                      german: (chunks) => <span lang="de">{chunks}</span>,
                    })}
                  </p>
                ) : null}
                {right ? null : (
                  <p className="text-sm text-muted">
                    {typed === ''
                      ? t('formEmpty')
                      : t.rich('formTyped', { german: (chunks) => <span lang="de">{chunks}</span>, typed })}
                  </p>
                )}
              </dd>
            </div>
          )
        })}
      </dl>
      <p className="mt-4 leading-7 text-muted">{englishOf(card)}</p>
      {card.memoryHook ? (
        <div className="mt-6">
          <MemoryHook hook={card.memoryHook} />
        </div>
      ) : null}
      <Link
        className="mt-4 inline-block text-sm font-semibold text-foreground underline underline-offset-4"
        href={`/words/${card.slug}`}
      >
        {t('wordPage')}
      </Link>
    </section>
  )
}
