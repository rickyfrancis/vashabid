'use client'

import { MailWarning } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useActionState } from 'react'

import { PageContainer } from '@/components/layout/page-container'
import { Button } from '@/components/ui'
import { SessionEndBoundary } from '@/features/auth/session-end-boundary'
import { sendConfirmationAgain } from './actions'

/** Stays above every page until the learner has confirmed their address. Nothing else waits for it. */
export function ConfirmAddressReminder({ email }: { email: string }) {
  const t = useTranslations('AccountLinks')

  return (
    <aside
      aria-label={t('reminderLabel')}
      className="relative z-10 border-b border-warning/30 bg-warning/10"
      data-testid="confirm-address-reminder"
    >
      <PageContainer>
        {/* A session that has ended is said here: the page below stays as it is. */}
        <SessionEndBoundary part>
          <ReminderForm email={email} />
        </SessionEndBoundary>
      </PageContainer>
    </aside>
  )
}

function ReminderForm({ email }: { email: string }) {
  const t = useTranslations('AccountLinks')
  const [state, formAction, pending] = useActionState(sendConfirmationAgain, { status: 'idle' })

  return (
    <form action={formAction} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <p className="flex min-w-0 gap-3 text-sm leading-6 text-foreground" role="status">
        <MailWarning aria-hidden="true" className="mt-0.5 shrink-0 text-warning" size={18} />
        <span className="min-w-0 break-words">{state.status === 'sent' ? t('reminderSent', { email }) : t('reminder', { email })}</span>
      </p>
      {state.status === 'sent' ? null : (
        <Button className="shrink-0 self-start sm:self-auto" disabled={pending} size="sm" type="submit" variant="secondary">
          {pending ? t('reminderSending') : t('reminderSend')}
        </Button>
      )}
    </form>
  )
}
