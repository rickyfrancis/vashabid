import { Scale } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useId } from 'react'

import { PageContainer } from '@/components/layout'
import { Card } from '@/components/ui'
import { CreditLink, LicenseText } from '@/features/credits/credit-line'
import type { SourcesPageViewModel, SourceViewModel } from './types'

/** What Vashabid uses a source for: our own words, kept by the source's key; a general sentence until they are written. */
function useDescription(key: null | string): string {
  const t = useTranslations('Sources')
  const described = `uses.${key}` as 'uses.tatoeba'
  return key && t.has(described) ? t(described) : t('generalUse')
}

function SourceItem({ source }: { source: SourceViewModel }) {
  const t = useTranslations('Sources')
  const description = useDescription(source.key)

  return (
    <Card className="p-5 sm:p-6">
      <h2 className="break-words font-display text-xl font-semibold text-foreground">
        <CreditLink href={source.url}>{source.name}</CreditLink>
      </h2>
      <p className="mt-2 leading-7 text-foreground">{description}</p>
      <dl className="mt-3 grid gap-x-4 gap-y-1 text-sm leading-6 text-muted sm:grid-cols-[auto_minmax(0,1fr)]">
        {source.license ? (
          <>
            <dt className="font-semibold">{t('license')}</dt>
            {/* The source's own words, as Wörter has them: not translated. */}
            <dd className="break-words" lang="en">
              <LicenseText text={source.license} />
            </dd>
          </>
        ) : null}
        {source.attribution ? (
          <>
            <dt className="font-semibold">{t('attribution')}</dt>
            <dd className="break-words" lang="en">
              {source.attribution}
            </dd>
          </>
        ) : null}
      </dl>
    </Card>
  )
}

/**
 * The list of German towns that a position is matched against (#257). The one source that is not Wörter's: the site
 * keeps it itself, as `scripts/make-german-towns.ts` made it.
 */
function Towns() {
  const t = useTranslations('Sources')
  const titleId = useId()

  return (
    <Card aria-labelledby={titleId} className="mt-4 p-5 sm:p-6" role="region">
      <h2 className="font-display text-xl font-semibold text-foreground" id={titleId}>{t('towns.title')}</h2>
      <p className="mt-2 leading-7 text-foreground">{t('towns.use')}</p>
      <p className="mt-2 leading-7 text-foreground">{t('towns.adapted')}</p>
      <dl className="mt-3 grid gap-x-4 gap-y-1 text-sm leading-6 text-muted sm:grid-cols-[auto_minmax(0,1fr)]">
        <dt className="font-semibold">{t('license')}</dt>
        <dd lang="en">
          <LicenseText text="CC BY 4.0" />
        </dd>
        <dt className="font-semibold">{t('attribution')}</dt>
        <dd lang="en">
          <CreditLink href="https://www.geonames.org/">GeoNames</CreditLink>
        </dd>
      </dl>
    </Card>
  )
}

/**
 * The sources page (#97, ADR 0007), linked from every page's footer: each
 * outside source of Wörter's content with its link, its license, whom to
 * credit and what Vashabid uses it for, and the site's own list of towns.
 */
export function SourcesPageContent({ page }: { page: SourcesPageViewModel }) {
  const t = useTranslations('Sources')

  return (
    <PageContainer className="flex-1 py-10 sm:py-14 lg:py-18">
      <Card className="border-t-4 border-t-brand-700 p-7 shadow-md sm:p-10 dark:border-t-brand-300">
        <p className="flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-brand-800 dark:text-brand-200">
          <span className="h-px w-8 bg-accent-500" />
          {t('eyebrow')}
        </p>
        <h1 className="mt-6 flex items-center gap-4 font-display text-4xl font-semibold tracking-[-0.03em] text-foreground sm:text-5xl">
          <Scale aria-hidden="true" className="shrink-0 text-accent-600 dark:text-accent-300" size={36} strokeWidth={1.6} />
          {t('title')}
        </h1>
        <p className="mt-5 max-w-3xl text-lg text-muted">{t('description')}</p>
        <p className="mt-3 max-w-3xl text-muted">{t('adapted')}</p>
        <p className="mt-3 max-w-3xl text-muted">{t('creditedInPlace')}</p>
      </Card>

      {page.sources.length === 0 ? (
        <p className="mt-10 text-muted">{t('empty')}</p>
      ) : (
        <ul className="mt-10 space-y-4" data-testid="sources">
          {page.sources.map((source) => (
            <li key={source.id}>
              <SourceItem source={source} />
            </li>
          ))}
        </ul>
      )}

      <Towns />
    </PageContainer>
  )
}
