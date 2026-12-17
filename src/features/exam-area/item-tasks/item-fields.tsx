'use client'

import { useTranslations } from 'next-intl'
import { useId } from 'react'

import { Select } from '@/components/ui'
import { letterOf, NONE_FITS, trueFalseAnswers } from './rules'
import type { AskedItem } from './types'

/** What a match item can be matched to: an ad, a statement. The first is `a`. */
export interface MatchTargets {
  labels: string[]
  /** What `x` means, where nothing may fit. */
  none?: string
}

export interface ItemFieldProps {
  answer: null | string
  disabled: boolean
  item: AskedItem
  onAnswer: (answer: null | string) => void
}

/** One exam item to answer, in the form its type has on paper. */
export function ItemField({ targets, ...props }: ItemFieldProps & { targets?: MatchTargets }) {
  if (props.item.type === 'match') return <MatchField {...props} targets={targets ?? { labels: [] }} />
  return <RadioField {...props} />
}

/** Three options, or *richtig* and *falsch*. */
function RadioField({ answer, disabled, item, onAnswer }: ItemFieldProps) {
  const name = useId()
  const choices =
    item.type === 'true-false'
      ? trueFalseAnswers.map((value) => ({ letter: null, text: value, value }))
      : item.options.map((text, index) => ({ letter: letterOf(index), text, value: letterOf(index) }))
  return (
    <fieldset className="rounded-2xl border border-border bg-surface-raised p-3" disabled={disabled} lang="de">
      <legend className="sr-only">{item.number}. {item.prompt}</legend>
      <p aria-hidden="true" className="px-1 pb-2 font-semibold leading-7 text-foreground">{item.number}. {item.prompt}</p>
      <div className={item.type === 'true-false' ? 'grid grid-cols-2 gap-2' : 'grid gap-2'}>
        {choices.map(({ letter, text, value }) => (
          <label
            className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-border px-3 py-2 has-checked:border-brand-700 has-checked:bg-brand-50 has-focus-visible:ring-2 has-focus-visible:ring-focus dark:has-checked:border-brand-300 dark:has-checked:bg-brand-950"
            key={value}
          >
            <input checked={answer === value} className="size-5 shrink-0 accent-brand-700 dark:accent-brand-300" name={name} onChange={() => onAnswer(value)} type="radio" value={value} />
            <span className="min-w-0 break-words">
              {letter ? <><span className="mr-1 font-semibold">{letter}</span> </> : null}
              {text}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/** A native list: it opens as the phone's own picker, and needs no dragging. */
function MatchField({ answer, disabled, item, onAnswer, targets }: ItemFieldProps & { targets: MatchTargets }) {
  const t = useTranslations('ExamItems')
  const id = useId()
  return (
    <div className="rounded-2xl border border-border bg-surface-raised p-3">
      <label className="block px-1 pb-2 font-semibold leading-7 text-foreground" htmlFor={id} lang="de">{item.number}. {item.prompt}</label>
      <Select disabled={disabled} id={id} onChange={(event) => onAnswer(event.target.value || null)} size="lg" value={answer ?? ''}>
        <option value="">{t('choose')}</option>
        {targets.labels.map((label, index) => (
          <option key={index} lang="de" value={letterOf(index)}>{letterOf(index)}: {label}</option>
        ))}
        {targets.none ? <option value={NONE_FITS}>{NONE_FITS}: {targets.none}</option> : null}
      </Select>
    </div>
  )
}

/** An item that is a gap in a text: its options open where the word is missing. */
export function GapField({ answer, disabled, item, onAnswer }: ItemFieldProps) {
  const t = useTranslations('ExamItems')
  return (
    <select
      aria-label={t('gap', { number: item.number })}
      className="mx-0.5 h-11 max-w-full rounded-lg border-2 border-brand-700 bg-surface px-1 text-base font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-70 dark:border-brand-300"
      disabled={disabled}
      onChange={(event) => onAnswer(event.target.value || null)}
      value={answer ?? ''}
    >
      <option value="">({item.number}) …</option>
      {item.options.map((option, index) => <option key={index} value={letterOf(index)}>{option}</option>)}
    </select>
  )
}
