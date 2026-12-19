import { useFormatter, useTranslations } from 'next-intl'
import { useId } from 'react'

import { PageContainer } from '@/components/layout'
import { Card } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import type { Operator } from '@/lib/operator'

const linkStyle =
  'rounded-sm font-semibold text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'

/** What the legal notice, the privacy policy and the terms have in common: the title, the date and one column of text. */
export function LegalPage({
  changed,
  children,
  description,
  title,
}: {
  /** A date of `lastChanged`. */
  changed: string
  children: React.ReactNode
  description: string
  title: string
}) {
  const format = useFormatter()
  const t = useTranslations('Legal')

  return (
    <PageContainer className="flex-1 py-10 sm:py-14 lg:py-18" size="narrow">
      <p className="legal-eyebrow flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-brand-800 dark:text-brand-200">
        <span className="h-px w-8 bg-accent-500" />
        {t('eyebrow')}
      </p>
      <h1 className="mt-5 break-words font-display text-4xl font-semibold tracking-[-0.03em] text-foreground sm:text-5xl">
        {title}
      </h1>
      <p className="mt-5 text-lg text-muted">{description}</p>
      <p className="mt-4 text-sm leading-6 text-muted">
        {t('lastChanged', { date: format.dateTime(new Date(changed), { dateStyle: 'long', timeZone: 'UTC' }) })}{' '}
        {t('precedence')}
      </p>
      <Card className="mt-8 space-y-10 p-6 sm:p-10">{children}</Card>
    </PageContainer>
  )
}

export function Section({ children, title }: { children: React.ReactNode; title: string }) {
  const id = useId()

  return (
    <section aria-labelledby={id} className="space-y-4 break-words leading-7 text-foreground">
      <h2 className="font-display text-2xl font-semibold tracking-tight" id={id}>
        {title}
      </h2>
      {children}
    </section>
  )
}

export function Points({ children }: { children: React.ReactNode[] }) {
  return (
    <ul className="list-disc space-y-2 pl-6 marker:text-accent-600">
      {children.map((point, index) => (
        <li key={index}>{point}</li>
      ))}
    </ul>
  )
}

/** Technical names, such as cookies, each with what it is for. */
export function NamedPoints({ points, testId }: { points: { name: string; text: string }[]; testId: string }) {
  return (
    <dl className="space-y-4" data-testid={testId}>
      {points.map(({ name, text }) => (
        <div key={name}>
          <dt className="break-all font-mono text-sm font-semibold">{name}</dt>
          <dd className="mt-1">{text}</dd>
        </div>
      ))}
    </dl>
  )
}

export function TextLink({ children, href }: { children: React.ReactNode; href: string }) {
  return (
    <Link className={linkStyle} href={href}>
      {children}
    </Link>
  )
}

export function EmailLink({ address }: { address: string }) {
  return (
    <a className={linkStyle} href={`mailto:${address}`}>
      {address}
    </a>
  )
}

/** Who runs the site, or that nobody has entered it yet. Never a name or an address made up for the gap. */
export function OperatorDetails({ operator }: { operator: Operator | null }) {
  const t = useTranslations('Legal')
  if (!operator) return <p className="rounded-xl border border-border bg-surface-muted p-4">{t('operatorMissing')}</p>

  return (
    <address className="not-italic">
      {[operator.name, ...operator.address].map((line, index) => (
        <span className={index === 0 ? 'block font-semibold' : 'block'} key={index}>
          {line}
        </span>
      ))}
      <span className="mt-2 block">
        {t('email')}: <EmailLink address={operator.email} />
      </span>
    </address>
  )
}
