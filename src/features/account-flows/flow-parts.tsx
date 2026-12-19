'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useRef, type ReactNode } from 'react'
import { useFormStatus } from 'react-dom'

import { Button, Logo } from '@/components/ds'
import { SignedOutFrame } from '@/components/frame/signed-out-frame'
import { Link } from '@/features/i18n/navigation'
import { cn } from '@/lib/cn'


/** The one centred card of every account flow: the mark, the title, a line under it, then the flow. */
export function FlowCard({ children, description, title, wide }: { children: ReactNode; description?: string; title: string; wide?: boolean }) {
  return (
    <SignedOutFrame>
      <section aria-labelledby="flow-title" className={cn('flow-card', wide && 'flow-card-wide')}>
        <Logo className="flow-logo" />
        <h1 className="flow-title" id="flow-title">{title}</h1>
        {description ? <p className="flow-description">{description}</p> : null}
        {children}
      </section>
    </SignedOutFrame>
  )
}

export type SummaryItem = { id: string; message: string }

/**
 * What went wrong on a submit, in one place at the top, each linking to its field. It takes the focus when a new
 * answer comes (`answer` changes), so a screen reader says it and a keyboard goes on from there.
 */
export function ErrorSummary({ answer, items }: { answer: unknown; items: SummaryItem[] }) {
  const t = useTranslations('AccountFlow')
  const box = useRef<HTMLDivElement>(null)
  const count = items.length
  useEffect(() => {
    if (count > 0) box.current?.focus()
  }, [answer, count])
  if (count === 0) return null
  return (
    <div className="ds-notice ds-notice-danger flow-summary" ref={box} role="alert" tabIndex={-1}>
      <div className="ds-notice-body">
        <p className="ds-notice-title">{t('summaryTitle', { count })}</p>
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              <a href={`#${item.id}`}>{item.message}</a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

/** The submit button of a form: a spinner and the working label while the answer is awaited. */
export function FlowSubmit({ label, pendingLabel, testId }: { label: string; pendingLabel: string; testId: string }) {
  const { pending } = useFormStatus()
  return (
    <Button block data-testid={testId} loading={pending} loadingLabel={pending ? pendingLabel : undefined} size="lg" type="submit">
      {label}
    </Button>
  )
}

export function FlowLink({ children, className, href, ...rest }: { children: ReactNode; className?: string; href: string; 'data-testid'?: string }) {
  return (
    <Link className={cn(!className?.includes('ds-btn') && 'flow-link', className)} href={href} {...rest}>
      {children}
    </Link>
  )
}
