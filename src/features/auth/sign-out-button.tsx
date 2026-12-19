'use client'

import { useTranslations } from 'next-intl'
import { useRef, useState, type ReactNode } from 'react'

import { Button } from '@/components/ui'
import { useOutbox } from '@/features/installable-app/outbox-context'

/**
 * The submit button of the sign-out form. What waits on the device to be sent goes with the account (#169): when
 * recordings wait, the learner is told first. A plain submit button where the app is not around it, or before hydration.
 */
export function SignOutButton({ children, className, testId }: { children: ReactNode; className?: string; testId?: string }) {
  const t = useTranslations('InstallableApp.signOut')
  const app = useOutbox()
  const button = useRef<HTMLButtonElement>(null)
  const isDone = useRef(false)
  const [waiting, setWaiting] = useState(0)

  const signOut = async () => {
    try {
      await app?.outbox.discard(app.account)
    } catch {}
    isDone.current = true
    button.current?.form?.requestSubmit(button.current)
  }

  return (
    <>
      <button
        className={className}
        data-testid={testId}
        onClick={(event) => {
          if (!app || isDone.current) {
            isDone.current = false
            return
          }
          event.preventDefault()
          void app.outbox.waitingRecordings(app.account).then((count) => (count > 0 ? setWaiting(count) : signOut()), signOut)
        }}
        ref={button}
        type="submit"
      >
        {children}
      </button>
      {waiting > 0 ? (
        <div className="basis-full space-y-3 rounded-lg border border-border-strong bg-surface p-3 text-sm text-foreground">
          <p role="alert">{t('warning', { count: waiting })}</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setWaiting(0)} size="sm" type="button" variant="secondary">
              {t('cancel')}
            </Button>
            <Button onClick={() => void signOut()} size="sm" type="button">
              {t('anyway')}
            </Button>
          </div>
        </div>
      ) : null}
    </>
  )
}
