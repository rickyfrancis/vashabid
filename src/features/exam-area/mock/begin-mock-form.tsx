'use client'

import { useTranslations } from 'next-intl'
import { useActionState, useState } from 'react'

import { Button } from '@/components/ui'
import { beginMock } from './actions'

/** Begins a mock exam once the learner has said yes: its clock does not stop (#151). */
export function BeginMockForm({ locale, number }: { locale: string; number: number }) {
  const t = useTranslations('ExamMock')
  const [isAsking, setIsAsking] = useState(false)
  const [state, begin, isPending] = useActionState(beginMock.bind(null, number, locale), null)

  if (!isAsking) {
    return (
      <Button aria-label={t('beginLabel', { number })} className="w-full sm:w-auto" onClick={() => setIsAsking(true)} size="lg">
        {t('begin')}
      </Button>
    )
  }
  return (
    <form action={begin} className="space-y-3">
      <p className="font-semibold text-foreground">{t('beginQuestion')}</p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={isPending} size="lg" type="submit">{t(isPending ? 'beginning' : 'beginYes')}</Button>
        <Button onClick={() => setIsAsking(false)} size="lg" variant="secondary">{t('beginNo')}</Button>
      </div>
      {state && !isPending ? <p className="font-semibold text-error dark:text-accent-300" role="alert">{t(state.kind === 'unavailable' ? 'beginUnavailable' : 'beginFailed')}</p> : null}
    </form>
  )
}
