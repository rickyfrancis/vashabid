'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'

import { Button, Card } from '@/components/ui'
import { Checklist } from './checklist'
import { ConsentQuestion } from './consent-question'
import { PartHeading } from './part-heading'
import { problemOf, RequestProblem, type Problem } from './request-problem'
import { gradeLetterAgain } from './requests'
import type { GradingFailure } from './states'
import type { GradingOffer, WritingView } from './types'

/** Why a letter has no grade and what to do about it; until then the learner checks it themselves. */
export function LetterWithoutGrade({ account, arrives, consentWords, failure, letter, offer, onAgreed, onView, reason, task }: {
  account: number
  arrives: boolean
  consentWords?: { what: string; why: string }
  failure: GradingFailure
  letter: number
  offer: GradingOffer
  onAgreed: () => void
  onView: (view: null | WritingView) => void
  /** In place of the words for `failure`, where those speak of what this letter has not (#260). */
  reason?: string
  task: number
}) {
  const t = useTranslations('ExamWriting')
  const [state, setState] = useState<'busy' | 'idle' | Problem>('idle')
  const asks = failure === 'no-consent' && offer.kind === 'ask'

  async function again() {
    setState('busy')
    try {
      onView(await gradeLetterAgain(account, task, letter))
      setState('idle')
    } catch (error) {
      setState(problemOf(error))
    }
  }

  return (
    <>
      <Card className="space-y-3 p-5">
        <PartHeading arrives={arrives}>{t('failure.title')}</PartHeading>
        <p className="leading-7">{reason ?? (t.has(`failure.reasons.${failure}`) ? t(`failure.reasons.${failure}`) : t('failure.reasons.failed'))}</p>
        <p className="text-muted">{t('failure.kept')}</p>
        {asks || (failure === 'not-allowed' && offer.kind === 'unavailable') ? null : <Button disabled={state === 'busy'} onClick={again} variant="secondary">{t('failure.again')}</Button>}
        {state === 'idle' || state === 'busy' ? null : <RequestProblem problem={state} />}
      </Card>
      {asks ? (
        <ConsentQuestion
          account={account}
          words={consentWords}
          onAgreed={async () => {
            onAgreed()
            await again()
          }}
          provider={offer.provider}
        />
      ) : null}
      <Checklist />
    </>
  )
}
