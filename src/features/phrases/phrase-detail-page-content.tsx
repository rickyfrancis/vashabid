'use client'

import { ArrowLeft, ArrowRight, Languages, MessageSquareQuote, NotebookTabs } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { PageContainer } from '@/components/layout'
import { Badge, Card, buttonStyles } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import { InSupportLanguage, Translation } from '@/features/i18n/translation'
import type { PhraseDetailViewModel } from './types'

function Section({ children, icon, id, title }: { children: ReactNode; icon: ReactNode; id: string; title: string }) {
  return (
    <section aria-labelledby={id}>
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-accent-100 text-accent-800 dark:bg-accent-950 dark:text-accent-200">
          {icon}
        </span>
        <h2 className="font-display text-3xl font-semibold tracking-tight text-foreground" id={id}>
          {title}
        </h2>
      </div>
      <div className="mt-6">{children}</div>
    </section>
  )
}

/**
 * A phrase page (#26): the phrase with its variants, types and usage labels,
 * its English, German note and example, and the words it contains linked to
 * their word pages. German is marked `lang="de"`.
 */
export function PhraseDetailPageContent({ phrase }: { phrase: PhraseDetailViewModel }) {
  const t = useTranslations('Phrases')
  const usageLabel = useTranslations('UsageLabels')

  return (
    <PageContainer className="flex-1 py-10 sm:py-14 lg:py-18">
      <Link className={buttonStyles({ className: 'mb-7', variant: 'ghost' })} href="/phrases">
        <ArrowLeft aria-hidden="true" size={17} />
        {t('allPhrases')}
      </Link>

      <article data-testid={`phrase-detail-${phrase.slug}`}>
        <Card className="border-t-4 border-t-brand-700 p-7 shadow-md sm:p-10 lg:p-12 dark:border-t-brand-300">
          <p className="flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-brand-800 dark:text-brand-200">
            <span className="h-px w-8 bg-accent-500" />
            {t('eyebrow')}
          </p>
          <h1
            className="mt-8 font-display text-4xl font-semibold leading-tight tracking-[-0.03em] text-foreground sm:text-5xl lg:text-6xl"
            lang="de"
          >
            {phrase.phrase}
          </h1>
          {phrase.variants.length > 0 ? (
            <div className="mt-5">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted">{t('variantsTitle')}</p>
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-lg text-foreground">
                {phrase.variants.map((variant) => (
                  <li key={variant} lang="de">
                    {variant}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <ul aria-label={t('typesLabel')} className="mt-7 flex flex-wrap gap-2">
            {phrase.types.map((type) => (
              <li key={type}>
                <Badge tone={type === phrase.type ? 'brand' : 'neutral'}>{t(`types.${type}`)}</Badge>
              </li>
            ))}
          </ul>
          {phrase.usageLabels.length > 0 ? (
            <ul aria-label={t('usageLabelsLabel')} className="mt-3 flex flex-wrap gap-2">
              {phrase.usageLabels.map((label) => (
                <li key={label}>
                  <Badge tone="accent">{usageLabel(label)}</Badge>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>

        <div className="mt-10 space-y-12">
          <Section
            icon={<Languages aria-hidden="true" size={18} strokeWidth={1.8} />}
            id="phrase-english-title"
            title={phrase.banglaMeaning ? t('meaningTitle') : t('englishTitle')}
          >
            <div className="rounded-2xl border border-brand-200/80 bg-brand-50/55 p-5 sm:p-6 dark:border-brand-800 dark:bg-brand-950/25">
              <InSupportLanguage
                bangla={
                  phrase.banglaMeaning ? (
                    <p className="text-base leading-7 text-foreground" lang="bn">
                      {phrase.banglaMeaning}
                    </p>
                  ) : null
                }
                english={
                  phrase.english.length > 0 ? (
                    <ul className="list-disc space-y-2 pl-5 text-base leading-7 text-foreground" lang="en">
                      {phrase.english.map((term) => (
                        <li key={term}>{term}</li>
                      ))}
                    </ul>
                  ) : phrase.banglaMeaning ? null : (
                    <p className="italic text-muted">{t('noEnglish')}</p>
                  )
                }
              />
              <Translation bangla={phrase.banglaExplanation} className="mt-4 text-base leading-7 text-foreground" english={null} />
              {phrase.germanNote ? (
                <div className="mt-5 border-t border-border pt-4">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted">{t('germanNoteTitle')}</p>
                  <p className="mt-2 text-foreground" lang="de">
                    {phrase.germanNote}
                  </p>
                </div>
              ) : null}
            </div>
          </Section>

          {phrase.example ? (
            <Section
              icon={<MessageSquareQuote aria-hidden="true" size={18} strokeWidth={1.8} />}
              id="phrase-example-title"
              title={t('exampleTitle')}
            >
              <figure className="rounded-2xl border border-border bg-surface p-5 sm:p-6">
                <blockquote className="font-display text-xl font-medium leading-8 text-foreground" lang="de">
                  {phrase.example.german}
                </blockquote>
                {phrase.example.english || phrase.example.banglaTranslation ? (
                  <figcaption>
                    <Translation
                      bangla={phrase.example.banglaTranslation}
                      className="mt-2 text-sm leading-6 text-muted"
                      english={phrase.example.english}
                    />
                  </figcaption>
                ) : null}
              </figure>
            </Section>
          ) : null}

          {phrase.words.length > 0 ? (
            <Section
              icon={<NotebookTabs aria-hidden="true" size={18} strokeWidth={1.8} />}
              id="phrase-words-title"
              title={t('wordsTitle')}
            >
              <ul aria-label={t('wordsTitle')} className="grid gap-3 sm:grid-cols-2">
                {phrase.words.map((word) => (
                  <li key={word.slug}>
                    <Link
                      className="group flex items-center justify-between gap-4 rounded-2xl border border-border bg-surface p-4 transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                      data-testid={`phrase-word-${word.slug}`}
                      href={`/words/${word.slug}`}
                    >
                      <span className="font-display text-lg font-semibold text-foreground" lang="de">
                        {word.headword}
                      </span>
                      <span className="flex items-center gap-2">
                        {word.isHeadword ? <Badge tone="brand">{t('headwordMark')}</Badge> : null}
                        <ArrowRight
                          aria-hidden="true"
                          className="shrink-0 text-accent-600 transition group-hover:translate-x-1 dark:text-accent-300"
                          size={18}
                        />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
        </div>
      </article>
    </PageContainer>
  )
}
