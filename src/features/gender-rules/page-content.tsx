import { ExternalLink, Scale } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { PageContainer } from '@/components/layout'
import { Badge, Card, EmptyState } from '@/components/ui'
import type { GenderRuleViewModel, GenderRulesPageViewModel } from './types'

function Fact({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div>
      <dt className="text-xs font-bold uppercase tracking-[0.14em] text-muted">{label}</dt>
      <dd className="mt-1 font-semibold text-foreground">{children}</dd>
    </div>
  )
}

function GermanList({ heading: Heading, items, label }: { heading: 'h3' | 'h4'; items: string[]; label: string }) {
  if (items.length === 0) return null
  return (
    <div>
      <Heading className="text-xs font-bold uppercase tracking-[0.14em] text-muted">{label}</Heading>
      <ul className="mt-2 flex flex-wrap gap-2">
        {items.map((item) => (
          <li
            className="rounded-lg border border-border bg-surface px-2.5 py-1 text-sm text-foreground"
            key={item}
            lang="de"
          >
            {item}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** `nested`: the card stands under a heading of its own section. */
function RuleCard({ nested = false, rule }: { nested?: boolean; rule: GenderRuleViewModel }) {
  const Heading = nested ? 'h3' : 'h2'
  const ListHeading = nested ? 'h4' : 'h3'
  const t = useTranslations('GenderRules')
  const format = useFormatter()

  return (
    <article className="scroll-mt-24" id={rule.anchor}>
      <Card className="space-y-5 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Heading className="font-display text-3xl font-semibold text-foreground" lang="de">
            {rule.ending} → {rule.article}
          </Heading>
          {rule.listedOnWikipedia ? <Badge>{t('listedOnWikipedia')}</Badge> : null}
        </div>
        {rule.note ? <p className="text-sm leading-6 text-muted">{rule.note}</p> : null}
        <dl className="grid gap-4 sm:grid-cols-3">
          {rule.reliability !== null ? (
            <Fact label={t('reliabilityLabel')}>
              {format.number(rule.reliability, { maximumFractionDigits: 1, style: 'percent' })}
            </Fact>
          ) : null}
          {rule.listWords !== null ? (
            <Fact label={t('listWordsLabel')}>
              {t('listWordsValue', { count: rule.listWords, exceptions: rule.listWordExceptions ?? 0 })}
            </Fact>
          ) : null}
          {rule.nouns !== null ? (
            <Fact label={t('nounsLabel')}>{format.number(rule.nouns)}</Fact>
          ) : null}
        </dl>
        <GermanList heading={ListHeading} items={rule.examples} label={t('examplesLabel')} />
        <GermanList heading={ListHeading} items={rule.exceptions} label={t('exceptionsLabel')} />
      </Card>
    </article>
  )
}

/** The gender rules overview: endings that predict a noun's gender. */
export function GenderRulesPageContent({ page }: { page: GenderRulesPageViewModel }) {
  const t = useTranslations('GenderRules')

  return (
    <PageContainer className="flex-1 py-12 sm:py-16 lg:py-20">
      <header className="border-b border-border pb-8">
        <p className="flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-brand-800 dark:text-brand-200">
          <span className="h-px w-8 bg-accent-500" />
          {t('eyebrow')}
        </p>
        <h1 className="mt-5 max-w-3xl text-balance font-display text-5xl font-semibold leading-[0.98] tracking-[-0.035em] text-foreground sm:text-6xl">
          {t('title')}
        </h1>
        <p className="mt-5 max-w-2xl text-pretty text-lg leading-8 text-muted">{t('intro')}</p>
        <a
          className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 underline-offset-4 hover:underline dark:text-brand-300"
          href={page.referenceUrl}
          rel="noreferrer"
          target="_blank"
        >
          {t('referenceLink')}
          <ExternalLink aria-hidden="true" size={14} />
        </a>
      </header>
      {page.rules.length === 0 ? (
        <EmptyState
          className="mt-10"
          description={t('emptyDescription')}
          headingLevel={2}
          icon={Scale}
          title={t('emptyTitle')}
        />
      ) : (
        <div className="mt-10 grid gap-6 lg:grid-cols-2">
          {page.rules.map((rule) => (
            <RuleCard key={rule.anchor} rule={rule} />
          ))}
        </div>
      )}
      {page.tendencies.length > 0 ? (
        <section aria-labelledby="gender-tendencies-title" className="mt-16 border-t border-border pt-10">
          <h2
            className="text-balance font-display text-4xl font-semibold tracking-[-0.03em] text-foreground"
            id="gender-tendencies-title"
          >
            {t('tendenciesTitle')}
          </h2>
          <p className="mt-4 max-w-2xl text-pretty text-lg leading-8 text-muted">{t('tendenciesIntro')}</p>
          <div className="mt-8 grid gap-6 lg:grid-cols-2">
            {page.tendencies.map((tendency) => (
              <RuleCard key={tendency.anchor} nested rule={tendency} />
            ))}
          </div>
        </section>
      ) : null}
    </PageContainer>
  )
}
