'use client'

import { Check, X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useId } from 'react'

import { Badge, Button } from '@/components/ui'
import { GrammarTopicLink } from '@/features/grammar/topic-link'
import type { MatchTargets } from './item-fields'
import { letterOf, NONE_FITS } from './rules'
import type { AskedItem, CheckedItem } from './types'

/** An exam item after checking: right or not, the right answer, and why. */
export function CheckedItemCard({ checked, item, late, onShowInText, proof, targets }: {
  checked: CheckedItem
  item: AskedItem
  /** An answer that did not arrive in time; null for an emptied one. */
  late?: null | string
  /** A mock exam (#151): the sentence of the text or recording that proves the answer, where one is found. */
  proof?: null | string
  /** Where the explanation quotes the text. */
  onShowInText?: () => void
  targets?: MatchTargets
}) {
  const t = useTranslations('ExamItems')
  const titleId = useId()
  const { explanation, given, isRight, right } = checked

  const textOf = (answer: string) => {
    if (item.type !== 'match') return answer
    const label = answer === NONE_FITS ? targets?.none : targets?.labels[answer.charCodeAt(0) - 'a'.charCodeAt(0)]
    return label ? `${answer}: ${label}` : answer
  }

  return (
    <article aria-labelledby={titleId} className="space-y-3 rounded-2xl border border-border bg-surface-raised p-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 break-words font-semibold leading-7 text-foreground" id={titleId} lang={item.prompt ? 'de' : undefined}>
          {item.prompt ? `${item.number}. ${item.prompt}` : t('gap', { number: item.number })}
        </h3>
        <p className={`flex shrink-0 items-center gap-1 text-sm font-semibold ${isRight ? 'text-success dark:text-brand-200' : 'text-error dark:text-accent-300'}`}>
          {isRight ? <Check aria-hidden="true" size={18} /> : <X aria-hidden="true" size={18} />}
          <span>{t(isRight ? 'right' : 'wrong')}</span>
        </p>
      </div>

      {item.type === 'choice' ? (
        <ul className="space-y-1">
          {item.options.map((option, index) => {
            const letter = letterOf(index)
            return (
              <li className="flex flex-wrap items-center gap-x-2 gap-y-1" key={letter}>
                <span className={letter === right ? 'font-semibold text-foreground' : 'text-muted'} lang="de">{letter} {option}</span>
                {letter === right ? <Badge tone="success">{t('rightAnswer')}</Badge> : null}
                {letter === given ? <Badge>{t('yourAnswer')}</Badge> : null}
              </li>
            )
          })}
        </ul>
      ) : null}
      {item.type !== 'choice' || given === null ? (
        <dl className="space-y-1">
          <div>
            <dt className="mr-2 inline text-sm text-muted">{t('yourAnswer')}:</dt>
            <dd className="inline" lang={given ? 'de' : undefined}>{given ? textOf(given) : t('noAnswer')}</dd>
          </div>
          {item.type === 'choice' || isRight ? null : (
            <div>
              <dt className="mr-2 inline text-sm text-muted">{t('rightAnswer')}:</dt>
              <dd className="inline font-semibold text-foreground" lang="de">{textOf(right)}</dd>
            </div>
          )}
        </dl>
      ) : null}

      {late === undefined ? null : (
        <p>
          <span className="mr-2 text-sm font-semibold text-error dark:text-accent-300">{t('notCountedAnswer')}:</span>
          <span lang={late ? 'de' : undefined}>{late ? answerText(item, late, textOf) : t('noAnswer')}</span>
        </p>
      )}

      <div className="space-y-2 border-l-4 border-brand-200 pl-3 leading-7 dark:border-brand-800">
        <h4 className="text-sm font-semibold text-muted">{t('explanation')}</h4>
        <p lang="de">{explanation.german}</p>
        <p lang="en">{explanation.english}</p>
        {checked.topic ? <GrammarTopicLink topic={checked.topic} /> : null}
      </div>
      {proof ? (
        <p className="leading-7">
          <span className="mr-2 text-sm font-semibold text-muted">{t('proof')}</span>
          <q lang="de">{proof}</q>
        </p>
      ) : null}
      {onShowInText ? <Button onClick={onShowInText} size="sm" variant="secondary">{t('showInText')}</Button> : null}
    </article>
  )
}

const answerText = ({ options, type }: AskedItem, answer: string, textOf: (answer: string) => string) =>
  type === 'choice' ? `${answer} ${options[answer.charCodeAt(0) - 'a'.charCodeAt(0)] ?? ''}` : textOf(answer)
