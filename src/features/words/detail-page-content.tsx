'use client'

import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  AudioLines,
  BookOpenText,
  Gauge,
  Languages,
  MessagesSquare,
  NotebookPen,
  NotebookTabs,
  Tags,
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { PageContainer } from '@/components/layout'
import { Badge, Card, buttonStyles } from '@/components/ui'
import { WordExamListBadge } from '@/features/exam-area/words/word-exam-list-badge'
import type { WordExamList } from '@/features/exam-area/words/word-exam-lists.server'
import { FeedbackForm } from '@/features/feedback/feedback-form'
import { Link } from '@/features/i18n/navigation'
import { useSupportMode } from '@/features/i18n/support-mode-provider'
import { ScenarioSummaryCard } from '@/features/scenarios/scenario-summary-card'
import { VocabularyControls } from '@/features/learning/vocabulary-controls'
import type { ReviewStatusView, VocabularyStatus } from '@/features/learning/vocabulary-service'
import { WordReviewStatus } from '@/features/learning/word-review-status'
import { cn } from '@/lib/cn'
import { CefrBadge } from './word-figures'
import { WordExamples } from './word-examples'
import { WordReadingSentences } from '@/features/reading/word-reading-sentences'
import type { WordReadingSentenceViewModel } from '@/features/reading/word-reading-sentences-service'
import { VerbFormsSection } from './verb-forms-section'
import { WordMeanings } from './word-meanings'
import { WordRelations } from './word-relations'
import { WordFormsSections } from './word-forms-sections'
import { WordFrequencyFacts } from './word-frequency-facts'
import { WordSummaryCard } from './word-summary-card'
import { WordPronunciation, WordRecording } from './word-pronunciation'
import { WordOutsideLinks } from '@/features/outside-links/word-outside-links'
import type { OutsideLinkGroup } from '@/features/outside-links/fill'
import type { WordHooks } from '@/features/memory-hooks/types'
import { WordMemoryHook } from '@/features/memory-hooks/word-memory-hook'
import { WordMainPhrase, WordPhrases } from '@/features/phrases/word-phrases'
import type { WordPhrasesViewModel } from '@/features/phrases/types'
import { WordConfusables } from '@/features/mistakes/word-confusables'
import type { WordConfusablesViewModel } from '@/features/mistakes/types'
import { WordFalseFriend } from '@/features/false-friends/word-false-friend'
import type { WordQuizQuestion } from '@/features/word-quiz/questions'
import { WordQuiz } from '@/features/word-quiz/word-quiz'
import type { FalseFriendViewModel } from '@/features/false-friends/types'
import type {
  WordDetailLanguageViewModel,
  WordDetailPageViewModel,
} from './types'

function LanguagePanel({
  children,
  language,
  label,
}: {
  children: ReactNode
  language: 'bn' | 'en'
  label: string
}) {
  return (
    <div
      className={cn(
        'rounded-2xl border p-5 sm:p-6',
        language === 'bn'
          ? 'border-accent-300/80 bg-accent-50/55 dark:border-accent-800 dark:bg-accent-950/25'
          : 'border-brand-200/80 bg-brand-50/55 dark:border-brand-800 dark:bg-brand-950/25',
      )}
      lang={language}
    >
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted">
        {label}
      </p>
      <div className="mt-4 space-y-4 text-base leading-7 text-foreground">
        {children}
      </div>
    </div>
  )
}

function FallbackNotice() {
  const t = useTranslations('WordDetail')

  return (
    <p
      className="mt-4 flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm font-medium leading-6 text-warning"
      role="note"
    >
      <Languages aria-hidden="true" className="mt-0.5 shrink-0" size={16} />
      {t('fallbackNotice')}
    </p>
  )
}

function Meanings({ support }: { support: WordDetailPageViewModel['support'] }) {
  const t = useTranslations('WordDetail')
  const learnerSupport = useTranslations('LearnerSupport')
  const { supportMode } = useSupportMode()
  const banglaAvailable = Boolean(
    support.bangla &&
      (support.bangla.meanings.length > 0 || support.bangla.explanation),
  )
  const showEnglish = supportMode !== 'bn' || !banglaAvailable
  const showBangla = supportMode !== 'en' && banglaAvailable

  const content = (language: WordDetailLanguageViewModel) => (
    <>
      {language.meanings.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label={t('meaningsLabel')}>
          {language.meanings.map((meaning) => (
            <li
              className="rounded-full border border-current/15 bg-surface/70 px-3 py-1.5 font-semibold"
              key={meaning}
            >
              {meaning}
            </li>
          ))}
        </ul>
      ) : (
        // An imported word may have no English terms yet (das Okay).
        <p className="italic text-muted">{t('noMeanings')}</p>
      )}
      {language.explanation ? <p>{language.explanation}</p> : null}
    </>
  )

  return (
    <>
      <div
        className={cn(
          'grid gap-4',
          showEnglish && showBangla ? 'lg:grid-cols-2' : '',
        )}
      >
        {showEnglish ? (
          <LanguagePanel language="en" label={learnerSupport('englishLabel')}>
            {content(support.english)}
          </LanguagePanel>
        ) : null}
        {showBangla && support.bangla ? (
          <LanguagePanel language="bn" label={learnerSupport('banglaLabel')}>
            {content(support.bangla)}
          </LanguagePanel>
        ) : null}
      </div>
      {supportMode !== 'en' && !banglaAvailable ? <FallbackNotice /> : null}
    </>
  )
}

function Mistakes({ support }: { support: WordDetailPageViewModel['support'] }) {
  const t = useTranslations('WordDetail')
  const learnerSupport = useTranslations('LearnerSupport')
  const { supportMode } = useSupportMode()
  const english = support.english.commonMistakes
  const bangla = support.bangla?.commonMistakes ?? []
  const banglaAvailable = bangla.length > 0
  const showEnglish =
    english.length > 0 && (supportMode !== 'bn' || !banglaAvailable)
  const showBangla = supportMode !== 'en' && banglaAvailable

  if (english.length === 0 && !showBangla) return null

  return (
    <section aria-labelledby="word-mistakes-title">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-error/10 text-error">
          <AlertTriangle aria-hidden="true" size={18} strokeWidth={1.8} />
        </span>
        <h2
          className="font-display text-3xl font-semibold tracking-tight text-foreground"
          id="word-mistakes-title"
        >
          {t('mistakesTitle')}
        </h2>
      </div>
      <div
        className={cn(
          'mt-6 grid gap-4',
          showEnglish && showBangla ? 'lg:grid-cols-2' : '',
        )}
      >
        {showEnglish ? (
          <LanguagePanel language="en" label={learnerSupport('englishLabel')}>
            <ul className="list-disc space-y-2 pl-5">
              {english.map((mistake) => (
                <li key={mistake}>{mistake}</li>
              ))}
            </ul>
          </LanguagePanel>
        ) : null}
        {showBangla ? (
          <LanguagePanel language="bn" label={learnerSupport('banglaLabel')}>
            <ul className="list-disc space-y-2 pl-5">
              {bangla.map((mistake) => (
                <li key={mistake}>{mistake}</li>
              ))}
            </ul>
          </LanguagePanel>
        ) : null}
      </div>
      {supportMode !== 'en' && !banglaAvailable && english.length > 0 ? (
        <FallbackNotice />
      ) : null}
    </section>
  )
}

export function WordDetailPageContent({
  confusables = null,
  examLists = null,
  falseFriends = [],
  memoryHooks = null,
  outsideLinks = [],
  phrases = null,
  quiz = [],
  readingSentences = [],
  reviewStatus = null,
  vocabularyStatus = null,
  word,
}: {
  /** The words it is easily confused with, through mistakes (#33); null leaves them out. */
  confusables?: null | WordConfusablesViewModel
  /** The exams of the account whose word list has it (#229); null shows no badge. */
  examLists?: null | readonly WordExamList[]
  /** The false friends it is (#225); none leaves the warning out. */
  falseFriends?: FalseFriendViewModel[]
  /** Its memory hook and gender image (#86); null leaves them out. */
  memoryHooks?: null | WordHooks
  /** Its outside links (#28), filled from the templates; none leaves the section out. */
  outsideLinks?: readonly OutsideLinkGroup[]
  /** Its main phrase and the phrases with it (#26); null leaves them out. */
  phrases?: null | WordPhrasesViewModel
  /** Its practice quiz (#224); none leaves the section out. */
  quiz?: readonly WordQuizQuestion[]
  /** Reading sentences that contain it (#228); none leaves the section out. */
  readingSentences?: readonly WordReadingSentenceViewModel[]
  /** The learner's review status of the word (#226); null leaves it out. */
  reviewStatus?: null | ReviewStatusView
  /** Where the word stands in the reader's vocabulary; null leaves the controls out. */
  vocabularyStatus?: VocabularyStatus | null
  word: WordDetailPageViewModel
}) {
  const t = useTranslations('WordDetail')
  const wordType = useTranslations('WordTypes')
  const detailedWordType = useTranslations('DetailedWordTypes')
  const usageLabel = useTranslations('UsageLabels')
  const { supportMode } = useSupportMode()
  const banglaHints = word.support.bangla?.pronunciationHints ?? []
  const usageLabels = word.usageLabels.map((label) => usageLabel(label))

  return (
    <PageContainer className="flex-1 py-10 sm:py-14 lg:py-18">
      <Link
        className={buttonStyles({ className: 'mb-7', variant: 'ghost' })}
        href="/words"
      >
        <ArrowLeft aria-hidden="true" size={17} />
        {t('backToWords')}
      </Link>

      <article data-testid={`word-detail-${word.slug}`}>
        <header className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-stretch">
          <Card className="relative overflow-hidden border-t-4 border-t-brand-700 p-7 shadow-md sm:p-10 lg:p-12 dark:border-t-brand-300">
            <div
              aria-hidden="true"
              className="absolute -right-16 -top-20 size-64 rounded-full border border-brand-200/60 bg-brand-50/60 dark:border-brand-800/50 dark:bg-brand-950/30"
            />
            <div className="relative">
              <p className="flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-brand-800 dark:text-brand-200">
                <span className="h-px w-8 bg-accent-500" />
                {t('eyebrow')}
              </p>
              {phrases?.mainPhrase ? (
                // A word mostly learnt in a phrase (#26): the phrase is the headline.
                <WordMainPhrase
                  headword={[word.article, word.headword].filter(Boolean).join(' ')}
                  mainPhrase={phrases.mainPhrase}
                />
              ) : (
                <h1
                  className="mt-8 flex flex-wrap items-baseline gap-x-4 gap-y-2 font-display text-5xl font-semibold leading-none tracking-[-0.04em] text-foreground sm:text-6xl lg:text-7xl"
                  lang="de"
                >
                  {word.article ? (
                    <span className="text-2xl font-medium italic text-accent-700 sm:text-3xl dark:text-accent-300">
                      {word.article}
                    </span>
                  ) : null}
                  <span>{word.headword}</span>
                </h1>
              )}
              <div className="mt-7 flex flex-wrap gap-2">
                <CefrBadge estimated={word.cefrEstimated} level={word.cefrLevel} />
                <Badge>{wordType(word.wordType)}</Badge>
              </div>
              {usageLabels.length > 0 ? (
                <ul
                  aria-label={t('usageLabelsLabel')}
                  className="mt-3 flex flex-wrap gap-2"
                >
                  {usageLabels.map((label) => (
                    <li key={label}>
                      <Badge tone="accent">{label}</Badge>
                    </li>
                  ))}
                </ul>
              ) : null}
              {examLists ? <WordExamListBadge lists={examLists} /> : null}
              {vocabularyStatus ? (
                <div className="mt-7">
                  <VocabularyControls slug={word.slug} status={vocabularyStatus} />
                  <WordReviewStatus status={reviewStatus} />
                </div>
              ) : null}
              <WordPronunciation pronunciation={word.pronunciation} />
              {word.topics.length > 0 ? (
                <nav
                  aria-label={t('topicsLabel')}
                  className="mt-8 flex flex-wrap gap-2"
                >
                  {word.topics.map((topic) => (
                    <Link
                      className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                      href={`/words?topic=${encodeURIComponent(topic.slug)}`}
                      key={topic.slug}
                    >
                      <Badge className="gap-1.5">
                        <Tags aria-hidden="true" size={12} />
                        {topic.name}
                      </Badge>
                    </Link>
                  ))}
                </nav>
              ) : null}
            </div>
          </Card>

          <Card className="flex flex-col justify-between border-t-4 border-t-accent-500 bg-surface-muted/70 p-6 sm:p-7">
            <div>
              <span className="grid size-11 place-items-center rounded-xl bg-accent-100 text-accent-800 dark:bg-accent-950 dark:text-accent-200">
                <Gauge aria-hidden="true" size={21} strokeWidth={1.8} />
              </span>
              <h2 className="mt-6 font-display text-2xl font-semibold text-foreground">
                {t('quickFactsTitle')}
              </h2>
              <dl className="mt-5 divide-y divide-border text-sm">
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-muted">{t('wordTypeLabel')}</dt>
                  <dd className="font-semibold text-foreground">
                    {wordType(word.wordType)}
                  </dd>
                </div>
                {word.detailedWordTypes.length > 0 ? (
                  <div className="flex items-center justify-between gap-4 py-3">
                    <dt className="shrink-0 text-muted">{t('detailedWordTypesLabel')}</dt>
                    <dd className="text-right font-semibold text-foreground">
                      {word.detailedWordTypes.map((type) => detailedWordType(type)).join(', ')}
                    </dd>
                  </div>
                ) : null}
                <WordFrequencyFacts
                  coverage={word.coverage}
                  frequency={word.frequency}
                  moreCommonIn={word.moreCommonIn}
                  usedIn={word.usedIn}
                />
                {usageLabels.length > 0 ? (
                  <div className="flex items-center justify-between gap-4 py-3">
                    <dt className="text-muted">{t('usageLabel')}</dt>
                    <dd className="text-right font-semibold text-foreground">
                      {usageLabels.join(', ')}
                    </dd>
                  </div>
                ) : null}
              </dl>
            </div>
            <WordRecording
              headword={word.article ? `${word.article} ${word.headword}` : word.headword}
              pronunciation={word.pronunciation}
            />
          </Card>
        </header>

        <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-10">
          <div className="min-w-0 space-y-12">
            <section aria-labelledby="word-meaning-title">
              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-xl bg-brand-800 text-white dark:bg-brand-300 dark:text-brand-950">
                  <BookOpenText aria-hidden="true" size={18} strokeWidth={1.8} />
                </span>
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted">
                    {t('supportEyebrow')}
                  </p>
                  <h2
                    className="font-display text-3xl font-semibold tracking-tight text-foreground"
                    id="word-meaning-title"
                  >
                    {t('meaningTitle')}
                  </h2>
                </div>
              </div>
              <div className="mt-6">
                <Meanings support={word.support} />
                <WordFalseFriend falseFriends={falseFriends} />
              </div>
            </section>

            {memoryHooks ? <WordMemoryHook hooks={memoryHooks} slug={word.slug} status={vocabularyStatus} /> : null}
            <WordMeanings word={word} />
            <WordFormsSections forms={word} headword={word.headword} />
            {word.verb ? <VerbFormsSection verb={word.verb} /> : null}
            <WordRelations word={word} />

            <WordExamples
              examples={word.examples}
              hiddenExamples={word.hiddenExamples}
              newsSentences={word.newsSentences}
            />
            <WordReadingSentences
              noteShownAbove={word.examples.some((example) => example.comprehension)}
              sentences={readingSentences}
            />
            {phrases ? (
              <WordPhrases
                headword={word.article ? `${word.article} ${word.headword}` : word.headword}
                phrases={phrases}
              />
            ) : null}
            <Mistakes support={word.support} />
            {confusables ? <WordConfusables confusables={confusables} /> : null}

            {word.grammar.length > 0 ? (
              <section aria-labelledby="related-grammar-title">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-xl bg-accent-100 text-accent-800 dark:bg-accent-950 dark:text-accent-200">
                    <NotebookPen aria-hidden="true" size={18} strokeWidth={1.8} />
                  </span>
                  <h2
                    className="font-display text-3xl font-semibold tracking-tight text-foreground"
                    id="related-grammar-title"
                  >
                    {t('relatedGrammarTitle')}
                  </h2>
                </div>
                <ul className="mt-6 grid gap-3 sm:grid-cols-2">
                  {word.grammar.map((topic) => (
                    <li key={topic.slug}>
                      <Card
                        className="group relative flex items-center justify-between gap-4 p-4 transition hover:-translate-y-0.5 hover:shadow-md"
                        data-testid={`word-grammar-${topic.slug}`}
                      >
                        <div className="min-w-0">
                          <Badge tone="brand">{topic.cefrLevel}</Badge>
                          <p
                            className="mt-2 font-display text-lg font-semibold text-foreground"
                            lang="de"
                          >
                            <Link
                              className="rounded-md underline-offset-4 after:absolute after:inset-0 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                              href={`/grammar/${topic.slug}`}
                            >
                              {topic.name}
                            </Link>
                          </p>
                        </div>
                        <ArrowRight
                          aria-hidden="true"
                          className="shrink-0 text-accent-600 transition group-hover:translate-x-1 dark:text-accent-300"
                          size={18}
                        />
                      </Card>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {word.scenarios.length > 0 ? (
              <section aria-labelledby="related-scenarios-title">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-xl bg-accent-100 text-accent-800 dark:bg-accent-950 dark:text-accent-200">
                    <MessagesSquare
                      aria-hidden="true"
                      size={18}
                      strokeWidth={1.8}
                    />
                  </span>
                  <h2
                    className="font-display text-3xl font-semibold tracking-tight text-foreground"
                    id="related-scenarios-title"
                  >
                    {t('relatedScenariosTitle')}
                  </h2>
                </div>
                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                  {word.scenarios.map((scenario) => (
                    <ScenarioSummaryCard
                      key={scenario.slug}
                      scenario={scenario}
                      testId={`word-scenario-${scenario.slug}`}
                    />
                  ))}
                </div>
              </section>
            ) : null}

            {word.relatedWords.length > 0 ? (
              <section aria-labelledby="related-words-title">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-xl bg-accent-100 text-accent-800 dark:bg-accent-950 dark:text-accent-200">
                    <NotebookTabs aria-hidden="true" size={18} strokeWidth={1.8} />
                  </span>
                  <h2
                    className="font-display text-3xl font-semibold tracking-tight text-foreground"
                    id="related-words-title"
                  >
                    {t('relatedWordsTitle')}
                  </h2>
                </div>
                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                  {word.relatedWords.map((related) => (
                    <WordSummaryCard
                      key={related.slug}
                      testId={`word-related-${related.slug}`}
                      word={related}
                    />
                  ))}
                </div>
              </section>
            ) : null}
            <WordQuiz key={word.slug} questions={quiz} />
            <WordOutsideLinks groups={outsideLinks} />
          </div>

          <aside className="space-y-5 lg:sticky lg:top-8">
            {supportMode !== 'en' && banglaHints.length > 0 ? (
              <Card
                className="border-t-4 border-t-accent-500 p-6"
                lang="bn"
              >
                <span className="grid size-10 place-items-center rounded-xl bg-accent-100 text-accent-800 dark:bg-accent-950 dark:text-accent-200">
                  <AudioLines aria-hidden="true" size={18} strokeWidth={1.8} />
                </span>
                <h2 className="mt-5 font-display text-2xl font-semibold text-foreground">
                  {t('pronunciationTitle')}
                </h2>
                <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-6 text-muted">
                  {banglaHints.map((hint) => (
                    <li key={hint}>{hint}</li>
                  ))}
                </ul>
              </Card>
            ) : null}
          </aside>
        </div>
      </article>

      <FeedbackForm contentType="word" slug={word.slug} />
    </PageContainer>
  )
}
