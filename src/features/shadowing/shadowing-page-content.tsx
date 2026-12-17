'use client'

import { useTranslations } from 'next-intl'

import { PageContainer } from '@/components/layout/page-container'
import { EmptyState, buttonStyles } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import { ShadowingSession } from './shadowing-session'
import type { ShadowingPage } from './types'

/** The shadowing page (#87): a session, or where to go while no recorded sentence suits the learner. */
export function ShadowingPageContent({ page }: { page: ShadowingPage }) {
  const t = useTranslations('Shadowing')

  return (
    <PageContainer className="flex-1 py-10 sm:py-14" size="narrow">
      <div className="mx-auto max-w-3xl" data-testid="shadowing-page">
        <p className="flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-brand-800 dark:text-brand-200">
          <span className="h-px w-8 bg-accent-500" />
          {t('eyebrow')}
        </p>
        <h1 className="mt-4 font-display text-4xl font-semibold tracking-tight text-foreground">{t('title')}</h1>
        <p className="mb-8 mt-3 text-base leading-7 text-muted">{t('intro')}</p>
        {page.sentences.length > 0 ? (
          <ShadowingSession initial={page} signedIn={page.signedIn} />
        ) : (
          <EmptyState
            action={
              <Link className={buttonStyles()} href={page.readingHref}>
                {t('readingLink')}
              </Link>
            }
            description={t('empty')}
            headingLevel={2}
            title={t('emptyTitle')}
          />
        )}
      </div>
    </PageContainer>
  )
}
