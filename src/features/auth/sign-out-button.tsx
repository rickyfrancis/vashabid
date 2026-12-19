'use client'

import { useTranslations } from 'next-intl'
import { useState, type MouseEvent, type ReactNode } from 'react'

import { Button } from '@/components/ui'
import { letterBackup } from '@/features/exam-area/writing/letter-backup'
import { useOutbox } from '@/features/installable-app/outbox-context'
import { isSessionEnded } from '@/lib/private-installation/session-ended'
import { endSession } from './actions'

interface Waiting {
  form: FormData
  hasFailed: boolean
  letters: number
  recordings: number
}

/**
 * For the submit button of every sign-out form (#169). What waits on the device to be sent goes with the account: the
 * learner is told first, and it is deleted once the sign-out has succeeded. With nothing waiting, and before hydration,
 * the form is posted as it is. A session that ends any other way deletes nothing.
 */
export function useSignOutGuard(account: null | number) {
  const t = useTranslations('InstallableApp')
  const app = useOutbox()
  const [waiting, setWaiting] = useState<null | Waiting>(null)
  const [isBusy, setIsBusy] = useState(false)

  const onClick = (event: MouseEvent<HTMLButtonElement>) => {
    const button = event.currentTarget
    const form = button.form
    if (!form) return
    event.preventDefault()
    void (async () => {
      const letters = account === null ? 0 : new Set(letterBackup.find(account, {}).map(({ id }) => id)).size
      const recordings = (await app?.outbox.waitingRecordings(app.account).catch(() => 0)) ?? 0
      if (letters + recordings === 0) return form.requestSubmit(button)
      setWaiting({ form: new FormData(form), hasFailed: false, letters, recordings })
    })()
  }

  const signOut = async ({ form, ...rest }: Waiting) => {
    setIsBusy(true)
    let next: string
    try {
      next = await endSession(form)
    } catch (error) {
      // The session had ended before: that deletes nothing (only signing out does), and there is no session to end.
      if (isSessionEnded(error)) return window.location.assign(`/${String(form.get('locale'))}/login`)
      setWaiting({ form, ...rest, hasFailed: true })
      return setIsBusy(false)
    }
    try {
      if (account !== null) letterBackup.dropAccount(account)
      await app?.outbox.discard(app.account)
    } catch {}
    // A page loaded anew: nothing of the signed-out account is left on it.
    window.location.assign(next)
  }

  const warning = waiting ? (
    <div className="basis-full space-y-3 rounded-lg border border-border-strong bg-surface p-3 text-sm text-foreground">
      <p role="alert">
        {t(waiting.recordings === 0 ? 'signOut.warningLetters' : waiting.letters === 0 ? 'signOut.warning' : 'signOut.warningBoth', { letters: waiting.letters, recordings: waiting.recordings })}
      </p>
      {waiting.hasFailed ? <p className="font-semibold">{t('needsConnection')}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setWaiting(null)} size="sm" type="button" variant="secondary">
          {t('signOut.cancel')}
        </Button>
        <Button disabled={isBusy} onClick={() => void signOut(waiting)} size="sm" type="button">
          {t('signOut.anyway')}
        </Button>
      </div>
    </div>
  ) : null

  return { onClick, warning }
}

/** The sign-out button of the account menu. */
export function SignOutButton({ account, children, className, testId }: { account: number; children: ReactNode; className?: string; testId?: string }) {
  const { onClick, warning } = useSignOutGuard(account)
  return (
    <>
      <button className={className} data-testid={testId} onClick={onClick} type="submit">
        {children}
      </button>
      {warning}
    </>
  )
}
