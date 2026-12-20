'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useId, type ReactNode } from 'react'

import { cn } from '@/lib/cn'

export interface AnswerOption {
  /** The letter on the key; none where the text is all there is, as with *richtig*. */
  keyLabel?: string
  /** What a screen reader hears, where the text alone does not say it. */
  name?: string
  /** After checking: the right one, the one given and not right, or neither. */
  state?: 'correct' | 'given-correct' | 'wrong'
  text?: ReactNode
  value: string
}

/**
 * The answers to one question as keys: radio buttons, so the arrow keys and Space work by themselves. `rows`: one below
 * the other; `pair`: two side by side; `chips`: a row of letters. `legend` names the group, shown by `children`.
 */
export function AnswerKeys({ children, disabled, footer, lang, legend, onChange, options, radiogroup, value, variant = 'rows' }: {
  /** What is shown as the question, between the name of the group and its keys. */
  children?: ReactNode
  disabled?: boolean
  /** Below the keys, within the group. */
  footer?: ReactNode
  lang?: string
  legend: string
  onChange?: (value: string) => void
  options: AnswerOption[]
  /** Read out as a group of radio buttons rather than a group. */
  radiogroup?: boolean
  value: null | string
  variant?: 'chips' | 'pair' | 'rows'
}) {
  const t = useTranslations('Player.key')
  const name = useId()
  const locale = useLocale()
  const stateName = { correct: t('right'), 'given-correct': t('givenRight'), wrong: t('givenWrong') }
  return (
    <fieldset className="ds-pl-keys" disabled={disabled} lang={lang} role={radiogroup ? 'radiogroup' : undefined}>
      <legend className="ds-sr-only">{legend}</legend>
      {children}
      <div className={cn('ds-pl-options', `ds-pl-${variant}`)}>
        {options.map((option) => {
          const label = [option.keyLabel, option.name ?? (typeof option.text === 'string' ? option.text : undefined)].filter(Boolean).join(' ')
          return (
            <label className="ds-pl-option" data-state={option.state} key={option.value}>
              <input
                aria-describedby={option.state ? `${name}-${option.value}` : undefined}
                aria-label={label || undefined}
                checked={value === option.value}
                name={name}
                onChange={() => onChange?.(option.value)}
                readOnly={!onChange}
                type="radio"
                value={option.value}
              />
              {option.keyLabel ? <span aria-hidden="true" className="ds-pl-key">{option.keyLabel}</span> : null}
              {option.text === undefined ? null : <span aria-hidden="true" className="ds-pl-option-text">{option.text}</span>}
              {option.state ? (
                <>
                  <span aria-hidden="true" className="ds-pl-mark">{option.state === 'wrong' ? '✕' : '✓'}</span>
                  {/* Read with the key, in the page's language: the answer beside it is German. */}
                  <span hidden id={`${name}-${option.value}`} lang={locale}>{stateName[option.state]}</span>
                </>
              ) : null}
            </label>
          )
        })}
      </div>
      {footer}
    </fieldset>
  )
}
