'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'

import { Button, Card } from '@/components/ui'
import { ConsentQuestion } from './consent-question'
import { problemOf, RequestProblem, type Problem } from './request-problem'
import { gradeLetterAgain } from './requests'
import type { GradingFailure } from './states'
import type { GradingOffer, WritingView } from './types'

const checks = ['points', 'frame', 'address', 'verb', 'link', 'capitals', 'endings'] as const

/** Why a letter has no grade and what to do about it; until then the learner checks it themselves. */
export function LetterWithoutGrade({ failure, letter, offer, onAgreed, onView, task }: {
  failure: GradingFailure
  letter: number
  offer: GradingOffer
  onAgreed: () => void
  onView: (view: null | WritingView) => void
  task: number
}) {
  const t = useTranslations('ExamWriting')
  const [state, setState] = useState<'busy' | 'idle' | Problem>('idle')
  const asks = failure === 'no-consent' && offer.kind === 'ask'

  async function again() {
    setState('busy')
    try {
      onView(await gradeLetterAgain(task, letter))
      setState('idle')
    } catch (error) {
      setState(problemOf(error))
    }
  }

  return (
    <>
      <Card className="space-y-3 p-5">
        <h2 className="font-display text-2xl font-semibold text-foreground">{t('failure.title')}</h2>
        <p className="leading-7">{t.has(`failure.reasons.${failure}`) ? t(`failure.reasons.${failure}`) : t('failure.reasons.failed')}</p>
        <p className="text-muted">{t('failure.kept')}</p>
        {asks || failure === 'not-allowed' ? null : <Button disabled={state === 'busy'} onClick={again} variant="secondary">{t('failure.again')}</Button>}
        {state === 'idle' || state === 'busy' ? null : <RequestProblem problem={state} />}
      </Card>
      {asks ? (
        <ConsentQuestion
          onAgreed={async () => {
            onAgreed()
            await again()
          }}
          provider={offer.provider}
        />
      ) : null}
      <Card aria-label={t('checklist.title')} className="p-5" role="region">
        <h2 className="font-display text-2xl font-semibold text-foreground">{t('checklist.title')}</h2>
        <ul className="mt-2 divide-y divide-border">
          {checks.map((check) => (
            <li key={check}>
              <label className="flex min-h-12 items-start gap-3 py-3 leading-7">
                <input className="mt-1 size-5 shrink-0 accent-brand-700 dark:accent-brand-300" type="checkbox" />
                {t(`checklist.items.${check}`)}
              </label>
            </li>
          ))}
        </ul>
      </Card>
    </>
  )
}
