'use client'

import { RichText } from '@payloadcms/richtext-lexical/react'
import {
  AlertTriangle,
  ArrowLeft,
  BookOpenText,
  ExternalLink,
  Languages,
  NotebookPen,
  Quote,
  Route,
  Tags,
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { PageContainer } from '@/components/layout'
import { Badge, Card, buttonStyles, ScrollRegion } from '@/components/ui'
import { ExplanationCredit } from '@/features/credits/text-credits'
import { FeedbackForm } from '@/features/feedback/feedback-form'
import { OriginLink } from '@/features/exam-area/origin-link'
import { Link } from '@/features/i18n/navigation'
import { SessionEndBoundary } from '@/features/auth/session-end-boundary'
import { useSignupOpen } from '@/features/auth/signup-link'
import { useSupportMode } from '@/features/i18n/support-mode-provider'
import { ScenarioSummaryCard } from '@/features/scenarios/scenario-summary-card'
import { SupportSnippet } from '@/features/words/support-snippet'
import { WordSummaryCard } from '@/features/words/word-summary-card'
import { ExercisePlayer } from './exercises/exercise-player'
import { UnsavedResults, useKeptResults } from './exercises/kept-results'
import { GrammarPathStatus } from './grammar-path-status'
import { cn } from '@/lib/cn'
import type {
  GrammarDetailLanguageViewModel,
  GrammarDetailPageViewModel,
} from './types'
import { GrammarTopicExamples } from './examples/grammar-topic-examples'
import { TopicTraps } from '@/features/mistakes/topic-traps'
import type { TopicTrapsViewModel } from '@/features/mistakes/types'

function LanguagePanel({
  children,
  labelID,
  language,
  label,
}: {
  children: ReactNode
  labelID?: string
  language: 'bn' | 'en'
  label: string
}) {
  return (
    <div
      className={cn(
        // min-w-0: a grid item, so wide tables scroll inside it, not the page.
        'min-w-0 rounded-2xl border p-5 sm:p-6',
        language === 'bn'
          ? 'border-accent-300/80 bg-accent-50/55 dark:border-accent-800 dark:bg-accent-950/25'
          : 'border-brand-200/80 bg-brand-50/55 dark:border-brand-800 dark:bg-brand-950/25',
      )}
      lang={language}
    >
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted" id={labelID}>
        {label}
      </p>
      <div className="mt-4 space-y-4 text-base leading-7 text-foreground">
        {children}
      </div>
    </div>
  )
}

function FallbackNotice() {
  const t = useTranslations('GrammarDetail')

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

const richTextStyles =
  '[&_table]:w-full [&_table]:border-collapse [&_table]:text-sm [&_td]:border [&_td]:border-border [&_td]:px-3 [&_td]:py-2 [&_td]:align-top [&_th]:border [&_th]:border-border [&_th]:bg-surface-muted [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:font-semibold [&_h3]:font-display [&_h3]:text-xl [&_h3]:font-semibold [&_h3]:text-foreground [&_h4]:font-semibold [&_ol]:list-decimal [&_ol]:space-y-1 [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5 [&_code]:rounded [&_code]:bg-surface-muted [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-sm [&_a]:underline [&_a]:underline-offset-4 [&>*+*]:mt-4'

function Explanation({
  support,
}: {
  support: GrammarDetailPageViewModel['support']
}) {
  const t = useTranslations('GrammarDetail')
  const learnerSupport = useTranslations('LearnerSupport')
  const { supportMode } = useSupportMode()
  const banglaAvailable = Boolean(
    support.bangla &&
      (support.bangla.explanations.length > 0 ||
        support.bangla.commonMistakes.length > 0),
  )
  const showEnglish = supportMode !== 'bn' || !banglaAvailable
  const showBangla = supportMode !== 'en' && banglaAvailable

  // Wide tables scroll inside their language's explanations instead of the page (#242).
  const content = (language: GrammarDetailLanguageViewModel, labelID: string) => (
    <ScrollRegion className="space-y-4" labelledBy={`grammar-explanation ${labelID}`}>
      {language.explanations.map((explanation, index) => (
        <div className={cn('space-y-3', index > 0 ? 'border-t border-border pt-6' : null)} key={index}>
          <div className={richTextStyles}>
            <RichText data={explanation.text} disableContainer />
          </div>
          <ExplanationCredit credit={explanation.credit} />
        </div>
      ))}
    </ScrollRegion>
  )

  return (
    <section aria-labelledby="grammar-explanation">
      <p className="flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-brand-800 dark:text-brand-200">
        <span className="h-px w-8 bg-accent-500" />
        {t('supportEyebrow')}
      </p>
      <h2
        className="mt-4 font-display text-3xl font-semibold tracking-tight text-foreground"
        id="grammar-explanation"
      >
        {t('explanationTitle')}
      </h2>

      <div
        className={cn(
          'mt-6 grid gap-4',
          showEnglish && showBangla ? 'lg:grid-cols-2' : null,
        )}
      >
        {showEnglish ? (
          <LanguagePanel labelID="grammar-explanation-en" label={learnerSupport('englishLabel')} language="en">
            {content(support.english, 'grammar-explanation-en')}
          </LanguagePanel>
        ) : null}
        {showBangla && support.bangla ? (
          <LanguagePanel labelID="grammar-explanation-bn" label={learnerSupport('banglaLabel')} language="bn">
            {content(support.bangla, 'grammar-explanation-bn')}
          </LanguagePanel>
        ) : null}
      </div>

      {supportMode !== 'en' && !banglaAvailable ? <FallbackNotice /> : null}
    </section>
  )
}

function Mistakes({
  support,
}: {
  support: GrammarDetailPageViewModel['support']
}) {
  const t = useTranslations('GrammarDetail')
  const learnerSupport = useTranslations('LearnerSupport')
  const { supportMode } = useSupportMode()
  const banglaMistakes = support.bangla?.commonMistakes ?? []
  const banglaAvailable = banglaMistakes.length > 0
  const showEnglish = supportMode !== 'bn' || !banglaAvailable
  const showBangla = supportMode !== 'en' && banglaAvailable

  if (support.english.commonMistakes.length === 0 && !banglaAvailable) {
    return null
  }

  const list = (mistakes: string[]) => (
    <ul className="space-y-3">
      {mistakes.map((mistake) => (
        <li className="flex items-start gap-3" key={mistake}>
          <AlertTriangle
            aria-hidden="true"
            className="mt-1 shrink-0 text-warning"
            size={16}
          />
          <span>{mistake}</span>
        </li>
      ))}
    </ul>
  )

  return (
    <section aria-labelledby="grammar-mistakes">
      <h2
        className="font-display text-3xl font-semibold tracking-tight text-foreground"
        id="grammar-mistakes"
      >
        {t('mistakesTitle')}
      </h2>
      <div
        className={cn(
          'mt-6 grid gap-4',
          showEnglish && showBangla ? 'lg:grid-cols-2' : null,
        )}
      >
        {showEnglish && support.english.commonMistakes.length > 0 ? (
          <LanguagePanel label={learnerSupport('englishLabel')} language="en">
            {list(support.english.commonMistakes)}
          </LanguagePanel>
        ) : null}
        {showBangla ? (
          <LanguagePanel label={learnerSupport('banglaLabel')} language="bn">
            {list(banglaMistakes)}
          </LanguagePanel>
        ) : null}
      </div>
    </section>
  )
}

function Prerequisites({ topic }: { topic: GrammarDetailPageViewModel }) {
  const t = useTranslations('GrammarDetail')

  return (
    <section aria-labelledby="grammar-prerequisites">
      <h2
        className="flex items-center gap-2 font-display text-3xl font-semibold tracking-tight text-foreground"
        id="grammar-prerequisites"
      >
        <Route aria-hidden="true" className="text-accent-600 dark:text-accent-300" size={24} />
        {t('prerequisitesTitle')}
      </h2>
      {topic.prerequisites.length > 0 ? (
        <ul className="mt-6 flex flex-wrap gap-3">
          {topic.prerequisites.map((prerequisite) => (
            <li key={prerequisite.slug}>
              <OriginLink
                className={buttonStyles({ variant: 'secondary' })}
                data-testid={`grammar-prerequisite-${prerequisite.slug}`}
                href={`/grammar/${prerequisite.slug}`}
              >
                {prerequisite.englishTitle}
                <Badge tone="brand">{prerequisite.cefrLevel}</Badge>
              </OriginLink>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-muted">{t('noPrerequisites')}</p>
      )}
    </section>
  )
}

function OutsideLinks({ topic }: { topic: GrammarDetailPageViewModel }) {
  const t = useTranslations('GrammarDetail')

  if (topic.links.length === 0) return null

  return (
    <section aria-labelledby="grammar-links">
      <h2
        className="font-display text-3xl font-semibold tracking-tight text-foreground"
        id="grammar-links"
      >
        {t('linksTitle')}
      </h2>
      <ul className="mt-6 space-y-3">
        {topic.links.map((link) => (
          <li key={link.url}>
            <a
              className="inline-flex items-start gap-2 text-base font-medium text-foreground underline underline-offset-4 hover:text-brand-800 dark:hover:text-brand-200"
              href={link.url}
              rel="noopener noreferrer"
              target="_blank"
            >
              {link.title}
              <ExternalLink aria-hidden="true" className="mt-1 shrink-0" size={15} />
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Examples({ topic }: { topic: GrammarDetailPageViewModel }) {
  const t = useTranslations('GrammarDetail')

  if (topic.examples.length === 0) return null

  return (
    <section aria-labelledby="grammar-examples">
      <p className="flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-brand-800 dark:text-brand-200">
        <span className="h-px w-8 bg-accent-500" />
        {t('practiceEyebrow')}
      </p>
      <h2
        className="mt-4 font-display text-3xl font-semibold tracking-tight text-foreground"
        id="grammar-examples"
      >
        {t('examplesTitle')}
      </h2>
      <ol className="mt-6 space-y-5">
        {topic.examples.map((example, index) => (
          <li
            className="relative rounded-2xl border border-border bg-surface p-5 pl-14 sm:p-6 sm:pl-16"
            key={example.germanSentence}
          >
            <span
              aria-hidden="true"
              className="absolute left-5 top-5 grid size-7 place-items-center rounded-full bg-brand-800 font-mono text-xs font-bold text-white dark:bg-brand-300 dark:text-brand-950 sm:left-6 sm:top-6"
            >
              {index + 1}
            </span>
            <Quote
              aria-hidden="true"
              className="mb-2 text-accent-500"
              size={16}
            />
            <p
              className="font-display text-xl font-medium leading-8 text-foreground"
              lang="de"
            >
              {example.germanSentence}
            </p>
            <SupportSnippet className="mt-3" support={example.support} />
          </li>
        ))}
      </ol>
    </section>
  )
}

/** The exercise player of a signed-in learner: each result kept, and any that did not save shown, to save again. */
function KeptExercisePlayer({ topic }: { topic: GrammarDetailPageViewModel }) {
  const kept = useKeptResults()
  return (
    <div>
      <ExercisePlayer lastResults={topic.grammarPath?.lastResults} onResult={kept.keep} sets={topic.exerciseSets} />
      <UnsavedResults
        count={kept.unsaved}
        onSaveAgain={kept.saveAgain}
        refused={kept.refused}
        saving={kept.saving}
        signedOut={kept.signedOut}
      />
    </div>
  )
}

export function GrammarDetailPageContent({
  keepsResults = false,
  topic,
  traps = null,
}: {
  /** A signed-in learner's exercise results are kept; a visitor's are not. */
  keepsResults?: boolean
  topic: GrammarDetailPageViewModel
  /** Its common mistakes and real learner errors (#33); null leaves them out. */
  traps?: null | TopicTrapsViewModel
}) {
  const t = useTranslations('GrammarDetail')
  const tPath = useTranslations('GrammarPath')
  const signupOpen = useSignupOpen()

  return (
    <PageContainer
      className="flex-1 py-12 sm:py-16 lg:py-20"
      data-testid={`grammar-detail-${topic.slug}`}
    >
      <Link
        className="inline-flex items-center gap-2 text-sm font-semibold text-muted underline-offset-4 hover:text-foreground hover:underline"
        href="/grammar"
      >
        <ArrowLeft aria-hidden="true" size={16} />
        {t('backToGrammar')}
      </Link>

      <header className="mt-8 border-b border-border pb-8">
        <p className="flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-brand-800 dark:text-brand-200">
          <span className="h-px w-8 bg-accent-500" />
          {t('eyebrow')}
        </p>
        <h1 className="mt-5 text-balance font-display text-5xl font-semibold leading-[1] tracking-[-0.035em] text-foreground sm:text-6xl">
          {topic.englishTitle}
        </h1>
        <p
          className="mt-4 font-display text-2xl italic text-muted"
          lang="de"
        >
          {topic.name}
        </p>
        <p className="mt-6 max-w-3xl border-l-4 border-accent-500 pl-4 text-lg leading-8 text-foreground">
          {topic.summary}
        </p>
      </header>

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-12">
        <div className="min-w-0 space-y-12">
          {topic.grammarPath ? (
            <SessionEndBoundary part>
              <GrammarPathStatus path={topic.grammarPath} slug={topic.slug} />
            </SessionEndBoundary>
          ) : null}
          <Prerequisites topic={topic} />
          <Explanation support={topic.support} />
          <GrammarTopicExamples examples={topic.grammarExamples} hidden={topic.hiddenGrammarExamples} />
          <Examples topic={topic} />
          <Mistakes support={topic.support} />
          {traps ? <TopicTraps traps={traps} /> : null}
          {topic.exerciseSets.length === 0 ? null : keepsResults ? (
            <KeptExercisePlayer topic={topic} />
          ) : (
            <ExercisePlayer
              lastResults={topic.grammarPath?.lastResults}
              notice={tPath(signupOpen ? 'visitorResults' : 'visitorResultsClosed')}
              sets={topic.exerciseSets}
            />
          )}
          <OutsideLinks topic={topic} />

          {topic.relatedWords.length > 0 ? (
            <section aria-labelledby="grammar-related-words">
              <h2
                className="font-display text-3xl font-semibold tracking-tight text-foreground"
                id="grammar-related-words"
              >
                {t('relatedWordsTitle')}
              </h2>
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                {topic.relatedWords.map((word) => (
                  <WordSummaryCard
                    key={word.slug}
                    showWordType={false}
                    testId={`grammar-related-word-${word.slug}`}
                    word={word}
                  />
                ))}
              </div>
            </section>
          ) : null}

          {topic.scenarios.length > 0 ? (
            <section aria-labelledby="grammar-related-scenarios">
              <h2
                className="font-display text-3xl font-semibold tracking-tight text-foreground"
                id="grammar-related-scenarios"
              >
                {t('relatedScenariosTitle')}
              </h2>
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                {topic.scenarios.map((scenario) => (
                  <ScenarioSummaryCard
                    key={scenario.slug}
                    scenario={scenario}
                    testId={`grammar-scenario-${scenario.slug}`}
                  />
                ))}
              </div>
            </section>
          ) : null}
        </div>

        <aside className="lg:sticky lg:top-8 lg:self-start">
          <Card className="p-5 sm:p-6">
            <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-foreground">
              <NotebookPen aria-hidden="true" size={18} />
              {t('quickFactsTitle')}
            </h2>
            <dl className="mt-5 space-y-4 text-sm">
              <div>
                <dt className="font-semibold text-muted">{t('levelLabel')}</dt>
                <dd className="mt-1">
                  <Badge tone="brand">{topic.cefrLevel}</Badge>
                </dd>
              </div>
              {topic.order !== null ? (
                <div>
                  <dt className="font-semibold text-muted">{t('orderLabel')}</dt>
                  <dd className="mt-1 text-foreground">{t('orderValue', { order: topic.order })}</dd>
                </div>
              ) : null}
              {topic.category ? (
                <div>
                  <dt className="font-semibold text-muted">{t('categoryLabel')}</dt>
                  <dd className="mt-1 text-foreground">{topic.category}</dd>
                </div>
              ) : null}
              {topic.firstBatch !== null ? (
                <div>
                  <dt className="font-semibold text-muted">{t('firstBatchLabel')}</dt>
                  <dd className="mt-1 text-foreground">{t('firstBatchValue', { batch: topic.firstBatch })}</dd>
                </div>
              ) : null}
              {topic.sentenceShare !== null ? (
                <div>
                  <dt className="font-semibold text-muted">{t('sentenceShareLabel')}</dt>
                  <dd className="mt-1 text-foreground">
                    {t('sentenceShareValue', { share: topic.sentenceShare })}
                  </dd>
                </div>
              ) : null}
              {topic.topics.length > 0 ? (
                <div>
                  <dt className="font-semibold text-muted">
                    {t('topicsLabel')}
                  </dt>
                  <dd className="mt-2 flex flex-wrap gap-2">
                    {topic.topics.map((tag) => (
                      <Badge className="gap-1.5" key={tag.slug}>
                        <Tags aria-hidden="true" size={12} />
                        {tag.name}
                      </Badge>
                    ))}
                  </dd>
                </div>
              ) : null}
            </dl>
            <Link
              className={buttonStyles({
                className: 'mt-6 w-full',
                variant: 'secondary',
              })}
              href="/words"
            >
              <BookOpenText aria-hidden="true" size={16} />
              {t('relatedWordsTitle')}
            </Link>
          </Card>
        </aside>
      </div>

      {/* It says itself when the session has ended, keeping what was typed and the answers above. */}
      <FeedbackForm contentType="grammar-topic" slug={topic.slug} />
    </PageContainer>
  )
}
