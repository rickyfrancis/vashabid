'use client'

import { ExternalLink, Newspaper, Quote } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'
import { useId } from 'react'

import { Badge, Card } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import { Translation } from '@/features/i18n/translation'
import { RecordingCredit } from '@/features/recordings/recording-credit'
import type { RecordingCredit as RecordingCreditViewModel } from '@/features/recordings/sentence-recording'
import { ShadowSentenceLink } from '@/features/shadowing/shadowing-link'
import { ComprehensibleInputNote, ComprehensionBadge } from './comprehension'
import { ExampleGrammarTopics } from './example-grammar-topics'
import type {
  WordDetailExampleViewModel,
  WordDetailExamplesViewModel,
  WordDetailNewsSentenceViewModel,
} from './examples-view-model'
import { LinkedSentence } from './linked-sentence'

function SectionHeading({
  eyebrow,
  icon,
  id,
  title,
}: {
  eyebrow: string
  icon: React.ReactNode
  id: string
  title: string
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-10 place-items-center rounded-xl bg-brand-800 text-white dark:bg-brand-300 dark:text-brand-950">
        {icon}
      </span>
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted">{eyebrow}</p>
        <h2 className="font-display text-3xl font-semibold tracking-tight text-foreground" id={id}>
          {title}
        </h2>
      </div>
    </div>
  )
}

function ExampleItem({
  example,
  hintID,
  index,
}: {
  example: WordDetailExampleViewModel
  hintID: string
  index: number
}) {
  const t = useTranslations('WordExamples')

  return (
    <li>
      <Card className="relative overflow-hidden border-l-4 border-l-accent-500 p-6 sm:p-7">
        <span className="absolute right-5 top-4 font-mono text-4xl font-semibold text-border" aria-hidden="true">
          {String(index + 1).padStart(2, '0')}
        </span>
        <div className="flex flex-wrap gap-1.5 pr-12">
          <Badge tone="neutral">{t(`kinds.${example.kind}`)}</Badge>
          {example.meaningNumber !== null ? (
            <Badge tone="brand">{t('meaningLabel', { number: example.meaningNumber })}</Badge>
          ) : null}
          {example.comprehension ? <ComprehensionBadge comprehension={example.comprehension} /> : null}
        </div>
        <LinkedSentence
          className="mt-3 max-w-3xl pr-12 font-display text-2xl font-semibold leading-snug text-foreground sm:text-3xl"
          describedBy={hintID}
          segments={example.segments}
        />
        {example.grammarTopics.length > 0 ? (
          <div className="mt-4">
            <ExampleGrammarTopics topics={example.grammarTopics} />
          </div>
        ) : null}
        {example.englishTranslation || example.banglaTranslation || example.recordingUrl ? (
          <div className="mt-5 grid gap-3 border-t border-border pt-5 text-sm leading-6 text-muted">
            <Translation bangla={example.banglaTranslation} english={example.englishTranslation} />
            {example.recordingUrl ? (
              <Recording
                credit={example.recordingCredit}
                id={example.id}
                sentence={example.germanSentence}
                url={example.recordingUrl}
              />
            ) : null}
          </div>
        ) : null}
      </Card>
    </li>
  )
}

/** A recording link, played in a plain audio element (Vashabid stores no audio), with its credit (#54) and the way to shadow it (#87). */
function Recording({
  credit,
  id,
  sentence,
  url,
}: {
  credit: null | RecordingCreditViewModel
  id: number
  sentence: string
  url: string
}) {
  const t = useTranslations('WordExamples')
  return (
    <div className="grid gap-1.5">
      <audio
        aria-label={t('recordingLabel', { sentence })}
        className="h-10 w-full max-w-sm"
        controls
        preload="none"
        src={url}
      />
      <RecordingCredit credit={credit} />
      <ShadowSentenceLink germanSentence={sentence} sentence={`example-${id}`} />
    </div>
  )
}

function NewsItem({ hintID, sentence }: { hintID: string; sentence: WordDetailNewsSentenceViewModel }) {
  const format = useFormatter()
  const date = sentence.date
    ? format.dateTime(new Date(`${sentence.date}T12:00:00.000Z`), { dateStyle: 'long', timeZone: 'UTC' })
    : null

  return (
    <li className="border-b border-border py-4 last:border-b-0">
      {sentence.comprehension ? (
        <div className="mb-2">
          <ComprehensionBadge comprehension={sentence.comprehension} />
        </div>
      ) : null}
      <LinkedSentence
        className="font-display text-lg font-semibold leading-snug text-foreground"
        describedBy={hintID}
        segments={sentence.segments}
      />
      <Translation bangla={sentence.banglaTranslation} className="mt-1 text-sm text-muted" english={sentence.englishTranslation} />
      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        {sentence.articleUrl ? (
          <a
            className="inline-flex items-center gap-1 font-semibold text-accent-700 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-accent-300"
            href={sentence.articleUrl}
            rel="noopener noreferrer nofollow"
            target="_blank"
          >
            {sentence.source ?? sentence.articleUrl}
            <ExternalLink aria-hidden="true" size={12} />
          </a>
        ) : null}
        {date ? <time dateTime={sentence.date ?? undefined}>{date}</time> : null}
      </p>
      {sentence.recordingUrl ? (
        <div className="mt-3">
          <Recording credit={sentence.recordingCredit} id={sentence.id} sentence={sentence.germanSentence} url={sentence.recordingUrl} />
        </div>
      ) : null}
      {sentence.grammarTopics.length > 0 ? (
        <div className="mt-3">
          <ExampleGrammarTopics topics={sentence.grammarTopics} />
        </div>
      ) : null}
    </li>
  )
}

/** Says how to move between a sentence's linked words; the sentences' links point at it. */
function LinksHint({ id }: { id: string }) {
  const t = useTranslations('WordExamples')
  return (
    <p className="sr-only" id={id}>
      {t('linksHint')}
    </p>
  )
}

/**
 * The word page's examples in Wörter's order (with translation, kind, the
 * meaning they show and a recording link), then the news sentences in their
 * own "seen in the news" section. Every linked word of a sentence opens its
 * word page. A section without sentences is left out. When the learning
 * options hide sentences, the examples section says how many, with a link to
 * the settings.
 */
export function WordExamples({ examples, hiddenExamples, newsSentences }: WordDetailExamplesViewModel) {
  const t = useTranslations('WordExamples')
  const examplesHintID = useId()
  const newsHintID = useId()

  return (
    <>
      {examples.length > 0 || hiddenExamples > 0 ? (
        <section aria-labelledby="word-examples-title">
          <SectionHeading
            eyebrow={t('eyebrow')}
            icon={<Quote aria-hidden="true" size={18} strokeWidth={1.8} />}
            id="word-examples-title"
            title={t('title')}
          />
          {hiddenExamples > 0 ? (
            <p className="mt-4 text-sm text-muted" data-testid="word-hidden-examples">
              {t('hiddenExamples', { count: hiddenExamples })}{' '}
              <Link className="font-semibold text-foreground underline underline-offset-4" href="/settings">
                {t('changeLearningOptions')}
              </Link>
            </p>
          ) : null}
          {examples.length > 0 ? (
            <>
              {examples.some((example) => example.comprehension) ? <ComprehensibleInputNote /> : null}
              <LinksHint id={examplesHintID} />
              <ol className="mt-6 space-y-4">
                {examples.map((example, index) => (
                  <ExampleItem
                    example={example}
                    hintID={examplesHintID}
                    index={index}
                    key={`${example.germanSentence}-${index}`}
                  />
                ))}
              </ol>
            </>
          ) : null}
        </section>
      ) : null}
      {newsSentences.length > 0 ? (
        <section aria-labelledby="word-news-title">
          <SectionHeading
            eyebrow={t('newsEyebrow')}
            icon={<Newspaper aria-hidden="true" size={18} strokeWidth={1.8} />}
            id="word-news-title"
            title={t('newsTitle')}
          />
          <p className="mt-3 text-sm text-muted">{t('newsDescription')}</p>
          <LinksHint id={newsHintID} />
          <Card className="mt-4 px-6 py-2">
            <ul>
              {newsSentences.map((sentence, index) => (
                <NewsItem hintID={newsHintID} key={`${sentence.germanSentence}-${index}`} sentence={sentence} />
              ))}
            </ul>
          </Card>
        </section>
      ) : null}
    </>
  )
}
