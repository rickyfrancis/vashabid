'use client'

import { Check, X } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useId } from 'react'

import { buttonClass } from '@/components/ds'
import { AnswerKeys, type AnswerOption } from '@/components/player/answer-keys'
import { GrammarTopicLink } from '@/features/grammar/topic-link'
import type { MatchTargets } from '../item-tasks/item-fields'
import { letterOf, NONE_FITS, trueFalseAnswers } from '../item-tasks/rules'
import type { AskedItem, CheckedItem } from '../item-tasks/types'

/** The keys of an item, in the form its type has on paper. */
function keysOf(item: AskedItem, targets?: MatchTargets): { options: AnswerOption[]; variant: 'chips' | 'pair' | 'rows' } {
  if (item.type === 'true-false') return { options: trueFalseAnswers.map((value) => ({ text: value, value })), variant: 'pair' }
  if (item.type === 'choice') return { options: item.options.map((text, index) => ({ keyLabel: letterOf(index), text, value: letterOf(index) })), variant: 'rows' }
  const options: AnswerOption[] = (targets?.labels ?? []).map((label, index) => ({ keyLabel: letterOf(index), name: label, value: letterOf(index) }))
  if (targets?.none) options.push({ keyLabel: NONE_FITS, name: targets.none, value: NONE_FITS })
  return { options, variant: 'chips' }
}

/** The number of the question in its circle, and what is asked. */
const Prompt = ({ item }: { item: AskedItem }) => (
  <p aria-hidden="true" className="ds-pl-prompt">
    <span className="ds-pl-number">{item.number}</span>
    <span>{item.prompt}</span>
  </p>
)

/** One exam item to answer. */
export function Question({ answer, disabled, item, onAnswer, targets }: {
  answer: null | string
  disabled: boolean
  item: AskedItem
  onAnswer: (answer: null | string) => void
  targets?: MatchTargets
}) {
  const t = useTranslations('Player')
  const locale = useLocale()
  return (
    <div className="ds-pl-question" lang="de">
      <AnswerKeys
        {...keysOf(item, targets)}
        disabled={disabled}
        footer={
          item.type === 'match' && answer !== null && !disabled ? (
            // A match may be left open again, as a list can.
            <button className={buttonClass({ size: 'sm', variant: 'quiet' })} lang={locale}
              onClick={(event) => {
                // The button goes with the answer: the focus moves to the first key.
                event.currentTarget.closest('fieldset')?.querySelector('input')?.focus()
                onAnswer(null)
              }}
              type="button"
            >{t('clearAnswer')}</button>
          ) : null
        }
        legend={`${item.number}. ${item.prompt ?? ''}`}
        onChange={onAnswer}
        value={answer}
      >
        <Prompt item={item} />
      </AnswerKeys>
    </div>
  )
}

/** An item after checking: its keys marked, then right or not, the right answer, and why. */
export function CheckedQuestion({ checked, item, late, onShowInText, proof, targets }: {
  checked: CheckedItem
  item: AskedItem
  /** An answer that did not arrive in time; null for an emptied one. */
  late?: null | string
  /** A mock exam: the sentence of the text or recording that proves the answer. */
  proof?: null | string
  onShowInText?: () => void
  targets?: MatchTargets
}) {
  const t = useTranslations('ExamItems')
  const titleId = useId()
  const { explanation, given, isRight, right } = checked
  const { options, variant } = keysOf(item, targets)
  const marked = options.map((option) => ({
    ...option,
    state: option.value === right ? (option.value === given ? ('given-correct' as const) : ('correct' as const)) : option.value === given ? ('wrong' as const) : undefined,
  }))
  const textOf = (answer: string) => {
    if (item.type === 'choice') return `${answer} ${item.options[answer.charCodeAt(0) - 'a'.charCodeAt(0)] ?? ''}`
    if (item.type !== 'match') return answer
    const label = answer === NONE_FITS ? targets?.none : targets?.labels[answer.charCodeAt(0) - 'a'.charCodeAt(0)]
    return label ? `${answer}: ${label}` : answer
  }

  return (
    <article aria-labelledby={titleId} className="ds-pl-question" data-wrong={isRight ? undefined : ''}>
      <div className="ds-pl-verdict-head">
        <h3 className="ds-pl-prompt" id={titleId} lang={item.prompt ? 'de' : undefined}>
          {item.prompt ? (
            <><span className="ds-pl-number">{item.number}</span><span className="ds-sr-only">.</span>{' '}<span>{item.prompt}</span></>
          ) : (
            t('gap', { number: item.number })
          )}
        </h3>
        <p className="ds-pl-verdict" data-right={isRight || undefined}>
          {isRight ? <Check aria-hidden="true" /> : <X aria-hidden="true" />}
          <span>{t(isRight ? 'right' : 'wrong')}</span>
        </p>
      </div>
      {/* A gap's words stand in the text; its keys are not asked again here. */}
      {item.prompt ? <AnswerKeys disabled legend={`${item.number}. ${item.prompt}`} lang="de" options={marked} value={given} variant={variant} /> : null}
      <dl className="ds-pl-answers">
        <div>
          <dt>{t('yourAnswer')}:</dt> <dd lang={given ? 'de' : undefined}>{given ? textOf(given) : t('noAnswer')}</dd>
        </div>
        {isRight ? null : (
          <div>
            <dt>{t('rightAnswer')}:</dt> <dd data-right="" lang="de">{textOf(right)}</dd>
          </div>
        )}
      </dl>
      {late === undefined ? null : (
        <p className="ds-pl-late">
          <span>{t('notCountedAnswer')}:</span> <span lang={late ? 'de' : undefined}>{late ? textOf(late) : t('noAnswer')}</span>
        </p>
      )}
      <div className="ds-pl-why">
        <h4>{t('explanation')}</h4>
        <p lang="de">{explanation.german}</p>
        <p lang="en">{explanation.english}</p>
        {checked.topic ? <GrammarTopicLink topic={checked.topic} /> : null}
      </div>
      {proof ? <p><span className="ds-t-meta">{t('proof')}</span> <q lang="de">{proof}</q></p> : null}
      {onShowInText ? <button className={buttonClass({ size: 'sm', variant: 'secondary' })} onClick={onShowInText} type="button">{t('showInText')}</button> : null}
    </article>
  )
}
