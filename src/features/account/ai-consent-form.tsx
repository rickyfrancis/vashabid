'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'

import { Button } from '@/components/ui'
import { withdrawAiConsent } from './ai-consent-action'

/** For whoever agreed that their texts go to a provider of AI (#140): taking that back. */
export function AiConsentForm() {
  const t = useTranslations('Account')
  const [state, setState] = useState<'agreed' | 'busy' | 'failed' | 'withdrawn'>('agreed')

  async function withdraw() {
    setState('busy')
    const { kind } = await withdrawAiConsent().catch(() => ({ kind: 'failed' as const }))
    setState(kind)
  }

  return (
    <>
      <h3 className="text-lg font-semibold text-foreground">{t('aiTitle')}</h3>
      {state === 'withdrawn' ? (
        <p className="mt-2 text-sm leading-6 text-muted" role="status">{t('aiWithdrawn')}</p>
      ) : (
        <>
          <p className="mt-2 text-sm leading-6 text-muted">{t('aiDescription')}</p>
          <Button className="mt-5" disabled={state === 'busy'} onClick={withdraw} variant="secondary">{t('aiWithdraw')}</Button>
          {state === 'failed' ? <p className="mt-3 text-sm font-semibold text-error dark:text-accent-300" role="alert">{t('aiWithdrawFailed')}</p> : null}
        </>
      )}
    </>
  )
}
