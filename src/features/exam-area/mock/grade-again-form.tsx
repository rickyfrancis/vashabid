'use client'

import { useTranslations } from 'next-intl'
import { useActionState } from 'react'

import { Button } from '@/components/ui'
import { gradeMockLetterAgain, type GradeAgainState } from './actions'

/** The letter of a mock whose grading failed for a reason that passes, sent to be graded again (#151). */
export function GradeAgainForm({ mock }: { mock: number }) {
  const t = useTranslations('ExamMock.result')
  const [state, send, sending] = useActionState<GradeAgainState, FormData>(gradeMockLetterAgain.bind(null, mock), { status: 'idle' })
  return (
    <form action={send} className="space-y-2">
      <Button disabled={sending} type="submit" variant="secondary">{t('gradeAgain')}</Button>
      {state.status === 'failed' ? <p className="font-semibold text-error dark:text-accent-300" role="alert">{t('gradeAgainFailed')}</p> : null}
    </form>
  )
}
