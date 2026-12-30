'use client'

import { useTranslations } from 'next-intl'
import { useId, useState } from 'react'

import { Button, Card } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import { PartHeading } from './part-heading'
import { problemOf, RequestProblem, type Problem } from './request-problem'
import { agreeToAi } from './requests'

const known = ['anthropic', 'fake'] as const
type Known = (typeof known)[number]

/**
 * Asks before the first text goes to the provider of AI: what is sent, to whom, what for and for how long. What it says
 * of the provider is what its own pages say (docs/implementation-log/issue-140.md); the privacy policy says the same.
 */
export function ConsentQuestion({ account, arrives = false, namespace = 'ExamWriting', onAgreed, onDecline, provider, reads = false, words }: {
  account: number
  arrives?: boolean
  /** Whose words: what is sent differs. Each has `consent` and `providers`. */
  namespace?: 'ExamConversation' | 'ExamSpeakingPractice' | 'ExamWriting'
  onAgreed: () => Promise<void> | void
  onDecline?: () => Promise<void> | void
  provider: string
  /** Asked before photos of a handwritten letter are read: its title and button say so (fix 2). */
  reads?: boolean
  /** In place of what is sent and what for, where less is (#260): a sheet's letter has no photos. */
  words?: { what: string; why: string }
}) {
  const t = useTranslations(namespace)
  const titleId = useId()
  const [state, setState] = useState<'asking' | 'busy' | Problem>('asking')
  // A provider without words of its own can't be agreed to.
  if (!known.includes(provider as Known)) return null

  const answer = (work: () => Promise<boolean>) => async () => {
    setState('busy')
    try {
      setState((await work()) ? 'asking' : 'failed')
    } catch (error) {
      setState(problemOf(error))
    }
  }
  const agree = answer(async () => {
    if ((await agreeToAi(account, provider)).kind !== 'agreed') return false
    await onAgreed()
    return true
  })
  const decline = answer(async () => {
    await onDecline?.()
    return true
  })

  return (
    <Card aria-labelledby={titleId} className="space-y-3 p-5" role="region">
      <PartHeading arrives={arrives} id={titleId}>{t(reads ? 'consent.titleReads' : 'consent.title')}</PartHeading>
      <ul className="list-disc space-y-2 pl-5 leading-7">
        <li>{words?.what ?? t('consent.what')}</li>
        <li>{t('consent.whom', { provider: t(`providers.${provider as Known}`) })}</li>
        <li>{words?.why ?? t('consent.why')}</li>
        <li>{t(`consent.kept.${provider as Known}`)}</li>
      </ul>
      <p className="leading-7">{t('consent.withdraw')}</p>
      <p>
        <Link className="font-semibold text-brand-800 underline underline-offset-4 dark:text-brand-200" href="/privacy" target="_blank">{t('consent.more')}</Link>
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button disabled={state === 'busy'} onClick={agree} size="lg">{t(reads ? 'consent.agreeReads' : 'consent.agree')}</Button>
        {onDecline ? <Button disabled={state === 'busy'} onClick={decline} size="lg" variant="secondary">{t('consent.decline')}</Button> : null}
      </div>
      {state === 'failed' ? <p className="font-semibold text-error dark:text-accent-300" role="alert">{t('consent.failed')}</p> : null}
      {state !== 'asking' && state !== 'busy' && state !== 'failed' ? <RequestProblem problem={state} /> : null}
    </Card>
  )
}
