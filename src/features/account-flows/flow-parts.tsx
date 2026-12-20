'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useId, useRef, type MouseEventHandler, type ReactNode } from 'react'
import { useFormStatus } from 'react-dom'

import { Button, Logo, Notice, buttonClass } from '@/components/ds'
import { SignedOutFrame } from '@/components/frame/signed-out-frame'
import { Link, usePathname } from '@/features/i18n/navigation'
import { cn } from '@/lib/cn'


const legalLinks = [
  { href: '/privacy', name: 'privacy' },
  { href: '/legal-notice', name: 'legalNotice' },
  { href: '/terms', name: 'terms' },
] as const

/** The legal links and the other language of the site, at the same page with the same query (a mail link keeps its token). */
function FlowFooter() {
  const shell = useTranslations('Shell')
  const locale = useLocale()
  const pathname = usePathname()
  const query = useSearchParams().toString()
  const other = locale === 'bn' ? 'en' : 'bn'
  return (
    <footer className="flow-foot">
      {legalLinks.map(({ href, name }) => (
        <Link href={href} key={href}>{shell(name)}</Link>
      ))}
      <Link href={query ? `${pathname}?${query}` : pathname} lang={other} locale={other}>
        {other === 'bn' ? 'বাংলা' : 'English'}
      </Link>
    </footer>
  )
}

/** The panel beside the card on wide screens: the name, a line of German and what the site is. */
function SidePanel() {
  const t = useTranslations('AccountFlow')
  return (
    <aside aria-label={t('sideLabel')} className="flow-side">
      <Logo />
      <div className="flow-spec">
        <p className="flow-spec-de" lang="de">
          Jeden Tag ein <span className="flow-spec-mark">Schritt</span> weiter.
        </p>
        <p className="flow-spec-line">{t('sideLine')}</p>
      </div>
      <p className="flow-meta">© Vashabid</p>
    </aside>
  )
}

/** The one centred card of every account flow: the mark, the title, a line under it, then the flow. */
export function FlowCard({ children, description, footer = true, side, title, wide }: {
  children: ReactNode
  description?: string
  /** The legal links below; off where the site's own footer stands under the page. */
  footer?: boolean
  /** The panel of the sign-in design beside the card. */
  side?: boolean
  title: string
  wide?: boolean
}) {
  return (
    <SignedOutFrame>
      {/* The design system's root here, not in the frame, so that it stays whichever frame holds the flow. */}
      <div className={cn('flow-auth ds-root', side && 'flow-auth-split')}>
        {side ? <SidePanel /> : null}
        <div className={cn('flow-col', wide && 'flow-col-wide')}>
          <section aria-labelledby="flow-title" className="flow-card">
            <div className="flow-head">
              <Logo className="flow-logo" />
              <h1 className="flow-title" id="flow-title">{title}</h1>
              {description ? <p className="flow-description">{description}</p> : null}
            </div>
            {children}
          </section>
        </div>
        {footer ? <FlowFooter /> : null}
      </div>
    </SignedOutFrame>
  )
}

/** Confirms that the account is gone. It takes the focus: a status that is there when its page opens is not read out. */
export function DeletedNotice() {
  const t = useTranslations('Account')
  const focus = useCallback((node: HTMLDivElement | null) => node?.focus(), [])
  return (
    <div data-testid="account-deleted" ref={focus} tabIndex={-1}>
      <Notice tone="success">{t('deleted')}</Notice>
    </div>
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
  const id = useId()
  const count = items.length
  useEffect(() => {
    if (count > 0) box.current?.focus()
  }, [answer, count])
  if (count === 0) return null
  return (
    <div aria-describedby={`${id}-list`} aria-labelledby={`${id}-title`} className="ds-notice ds-notice-danger flow-summary" ref={box} role="group" tabIndex={-1}>
      <div className="ds-notice-body">
        <p className="ds-notice-title" id={`${id}-title`}>{t('summaryTitle', { count })}</p>
        <ul id={`${id}-list`}>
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
export function FlowSubmit({ label, onClick, pendingLabel, testId }: { label: string; onClick?: MouseEventHandler<HTMLButtonElement>; pendingLabel: string; testId: string }) {
  const { pending } = useFormStatus()
  return (
    <Button block data-testid={testId} loading={pending} loadingLabel={pending ? pendingLabel : undefined} onClick={onClick} size="lg" type="submit">
      {label}
    </Button>
  )
}

const linkClasses = {
  inline: 'flow-link',
  /** A link on a line of its own: tall enough to touch. */
  standalone: 'flow-link flow-link-standalone',
  primary: buttonClass({ block: true, size: 'lg' }),
  secondary: buttonClass({ block: true, size: 'lg', variant: 'secondary' }),
} as const

export function FlowLink({ children, href, variant = 'inline', ...rest }: {
  children: ReactNode
  href: string
  variant?: keyof typeof linkClasses
  'data-testid'?: string
}) {
  return (
    <Link className={linkClasses[variant]} href={href} {...rest}>
      {children}
    </Link>
  )
}
