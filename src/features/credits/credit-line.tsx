'use client'

import { useLocale, useTranslations } from 'next-intl'

import { cn } from '@/lib/cn'
import { licenseParts } from '@/lib/content'

/** A link in a credit: a new tab, said to a screen reader. Plain text without a link. */
export function CreditLink({ children, href }: { children: string; href: null | string }) {
  const t = useTranslations('Credits')
  if (!href) return <span>{children}</span>
  return (
    <a
      // Not hidden text in the link: the space before it would show in front of a full stop.
      aria-label={`${children} (${t('opensInNewTab')})`}
      className="rounded-sm font-semibold underline underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      href={href}
      rel="noopener noreferrer"
      target="_blank"
    >
      {children}
    </a>
  )
}

/** A license as its source words it, with each license it names linked to its deed. */
export function LicenseText({ text }: { text: string }) {
  return licenseParts(text).map((part, index) =>
    part.url ? (
      <CreditLink href={part.url} key={index}>
        {part.text}
      </CreditLink>
    ) : (
      part.text
    ),
  )
}

/** A credit next to what it credits (ADR 0006, ADR 0007): one small line of visible text and plain links. */
export function CreditLine({
  children,
  className,
  testId,
}: {
  children: React.ReactNode
  className?: string
  testId: string
}) {
  // Its words are the interface's, also inside an explanation in another language.
  const locale = useLocale()
  return (
    <p
      className={cn('flex flex-wrap gap-x-3 gap-y-1 text-xs leading-5 text-muted', className)}
      data-testid={testId}
      lang={locale}
    >
      {children}
    </p>
  )
}
