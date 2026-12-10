import { ExternalLink, Radio } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { PageContainer } from '@/components/layout'
import { Badge, Card } from '@/components/ui'
import type { GradedInputLinkViewModel, GradedInputPageViewModel } from './types'

/** An outside link: a new tab, without handing the page to the other site (`noopener noreferrer`). */
function ExternalAnchor({ children, className, href }: { children: React.ReactNode; className?: string; href: string }) {
  const t = useTranslations('GradedInput')
  return (
    <a className={className} href={href} rel="noopener noreferrer" target="_blank">
      {children}
      <span className="sr-only"> {t('opensInNewTab')}</span>
      <ExternalLink aria-hidden="true" className="ml-1 inline-block align-baseline" size={14} />
    </a>
  )
}

function GradedInputCard({ link }: { link: GradedInputLinkViewModel }) {
  const t = useTranslations('GradedInput')
  const range = link.cefr.min === link.cefr.max ? link.cefr.min : `${link.cefr.min}–${link.cefr.max}`

  return (
    <Card className="flex h-full flex-col gap-4 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-2xl font-semibold text-foreground">
            <ExternalAnchor
              className="rounded-md underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              href={link.url}
            >
              {link.name}
            </ExternalAnchor>
          </h2>
          <p className="mt-1 text-sm text-muted">{link.publisher}</p>
        </div>
        <p className="rounded-full bg-brand-50 px-3 py-1 text-sm font-semibold tabular-nums text-brand-900 dark:bg-brand-950 dark:text-brand-100">
          {link.untilBatch === null
            ? t('fitsFrom', { from: link.fromBatch })
            : t('fitsFromUntil', { from: link.fromBatch, until: link.untilBatch })}
        </p>
      </div>
      <p className="text-foreground">{link.description}</p>
      <div className="flex flex-wrap gap-1.5">
        <Badge tone="accent">
          {t('cefrRange', { range })}
          {link.cefr.estimated ? `, ${t('levelByEstimate')}` : ''}
        </Badge>
        {link.kinds.map((kind) => (
          <Badge key={kind}>{t(`kinds.${kind}`)}</Badge>
        ))}
        <Badge>{t(`transcripts.${link.transcript}`)}</Badge>
        <Badge>{t(`accounts.${link.account}`)}</Badge>
        {link.free ? <Badge>{t('free')}</Badge> : null}
        {link.complete ? <Badge>{t('complete')}</Badge> : null}
      </div>
      <p className="mt-auto border-t border-border pt-3 text-xs leading-5 text-muted">
        <span className="font-semibold text-foreground">{t('licenseNote')}: </span>
        {link.licenseNote}
        {link.termsUrl ? (
          <>
            {' '}
            <ExternalAnchor className="font-semibold text-foreground underline underline-offset-4" href={link.termsUrl}>
              {t('terms')}
            </ExternalAnchor>
          </>
        ) : null}
      </p>
    </Card>
  )
}

/**
 * The graded-input page (#34): free graded news, videos, podcasts and
 * readers in Wörter's order, each with the batch it fits from (and until),
 * its kinds, CEFR range, transcript and license note.
 */
export function GradedInputPageContent({ page }: { page: GradedInputPageViewModel }) {
  const t = useTranslations('GradedInput')

  return (
    <PageContainer className="flex-1 py-10 sm:py-14 lg:py-18">
      <Card className="border-t-4 border-t-brand-700 p-7 shadow-md sm:p-10 dark:border-t-brand-300">
        <p className="flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-brand-800 dark:text-brand-200">
          <span className="h-px w-8 bg-accent-500" />
          {t('eyebrow')}
        </p>
        <h1 className="mt-6 flex items-center gap-4 font-display text-4xl font-semibold tracking-[-0.03em] text-foreground sm:text-5xl">
          <Radio aria-hidden="true" className="shrink-0 text-accent-600 dark:text-accent-300" size={36} strokeWidth={1.6} />
          {t('title')}
        </h1>
        <p className="mt-5 max-w-3xl text-lg text-muted">{t('description')}</p>
      </Card>

      {page.links.length === 0 ? (
        <p className="mt-10 text-muted">{t('empty')}</p>
      ) : (
        <ol className="mt-10 grid gap-4 lg:grid-cols-2" data-testid="graded-input-links">
          {page.links.map((link) => (
            <li data-from-batch={link.fromBatch} key={link.id}>
              <GradedInputCard link={link} />
            </li>
          ))}
        </ol>
      )}
    </PageContainer>
  )
}
