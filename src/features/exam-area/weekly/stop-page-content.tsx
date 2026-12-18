'use client'

import { useTranslations } from 'next-intl'
import { useActionState } from 'react'

import { PageContainer } from '@/components/layout/page-container'
import { Button } from '@/components/ui'
import { stopWeeklyEmail, type StopState } from './actions'

/** The page the weekly email's link opens (#161). Opening it changes nothing, as mail programs open links themselves. */
export function StopPageContent({ account, token }: { account: string; token: string }) {
  const t = useTranslations('WeeklyEmailStop')
  const [state, stop, stopping] = useActionState<StopState, FormData>(stopWeeklyEmail, { status: 'idle' })
  return (
    <PageContainer className="py-10" size="narrow">
      <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">{t('title')}</h1>
      {state.status === 'stopped' ? (
        <p className="mt-4 leading-7" role="status">{t('stopped')}</p>
      ) : (
        <form action={stop} className="mt-4 space-y-4">
          <p className="leading-7 text-muted">{t('intro')}</p>
          <input name="account" type="hidden" value={account} />
          <input name="token" type="hidden" value={token} />
          <Button disabled={stopping} type="submit">{t('stop')}</Button>
          {state.status === 'dead-link' ? <p className="font-semibold text-error" role="alert">{t('deadLink')}</p> : null}
        </form>
      )}
    </PageContainer>
  )
}
