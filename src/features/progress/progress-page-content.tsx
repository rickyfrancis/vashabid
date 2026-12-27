import { AudioLines, BookOpenText, Flame, Gauge, Layers, LogIn, NotebookPen, Repeat, Signal, Sprout } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'
import { useId, type ReactNode } from 'react'

import { PageContainer } from '@/components/layout'
import { Card, ScrollRegion } from '@/components/ui'
import { usePercent } from '@/features/batches/coverage-format'
import { SignupLink, WhenSignupOpen } from '@/features/auth/signup-link'
import { Link } from '@/features/i18n/navigation'
import type { Coverage } from '@/features/learning/coverage'
import { ShadowingLink } from '@/features/shadowing/shadowing-link'
import type { Day } from './review-days'
import type { CoverageHistory, ProgressView } from './service'

const linkStyles =
  'rounded-md font-semibold text-foreground underline underline-offset-4 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:hover:text-brand-200'

const tableStyles = 'w-full border-collapse text-left text-sm'
const cellStyles = 'border-b border-border px-3 py-2'
const headStyles = 'border-b border-border px-3 py-2 font-semibold text-foreground'

/** A day of the progress view, shown in the learner's language (a UTC day). */
function useDay() {
  const format = useFormatter()
  return (day: Day) => format.dateTime(new Date(`${day}T00:00:00.000Z`), { dateStyle: 'medium', timeZone: 'UTC' })
}

/** One section of the page, named by its heading. */
function Section({
  children,
  icon,
  id,
  title,
}: {
  children: ReactNode
  icon: ReactNode
  id: string
  title: string
}) {
  return (
    <section aria-labelledby={`progress-${id}-title`} className="mt-8" data-testid={`progress-${id}`}>
      <Card className="p-6 sm:p-8">
        <h2
          className="flex items-center gap-2 font-display text-2xl font-semibold tracking-tight text-foreground"
          id={`progress-${id}-title`}
        >
          {icon}
          {title}
        </h2>
        {children}
      </Card>
    </section>
  )
}

function Vocabulary({ vocabulary }: { vocabulary: ProgressView['vocabulary'] }) {
  const t = useTranslations('Progress')
  const format = useFormatter()
  const stages = [
    ['learning', t('stageLearning'), vocabulary.learning],
    ['learnt', t('stageLearnt'), vocabulary.learnt],
    ['known', t('stageKnown'), vocabulary.known],
  ] as const

  return (
    <Section icon={<Sprout aria-hidden="true" size={22} />} id="vocabulary" title={t('vocabularyTitle')}>
      <p className="mt-4 flex flex-wrap items-baseline gap-x-2 text-muted" data-testid="progress-words-total">
        <span className="font-display text-4xl font-semibold text-foreground">{format.number(vocabulary.total)}</span>
        {t('wordsTotal', { count: vocabulary.total })}
      </p>
      <dl className="mt-5 grid gap-3 sm:grid-cols-3">
        {stages.map(([stage, label, count]) => (
          <div
            className="rounded-xl border border-border bg-surface-muted px-4 py-3"
            data-testid={`progress-words-${stage}`}
            key={stage}
          >
            <dt className="text-sm font-semibold text-muted">{label}</dt>
            <dd className="mt-1 font-display text-2xl font-semibold text-foreground">{format.number(count)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-sm leading-6 text-muted">{t('stagesNote')}</p>
      {vocabulary.retired > 0 ? (
        <p className="mt-2 text-sm leading-6 text-muted">{t('retiredNote', { count: vocabulary.retired })}</p>
      ) : null}
    </Section>
  )
}

/** A share shown as a bar (decorative) beside its figure. */
function Share({ label, testId, value }: { label: string; testId?: string; value: number }) {
  const percent = usePercent()
  return (
    <div data-testid={testId}>
      <dt className="text-sm font-semibold text-muted">{label}</dt>
      <dd className="mt-1">
        <span className="font-display text-2xl font-semibold text-foreground">{percent(value)}</span>
        <span aria-hidden="true" className="mt-2 block h-2 overflow-hidden rounded-full bg-surface-muted">
          <span
            className="block h-full rounded-full bg-brand-700 dark:bg-brand-300"
            style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
          />
        </span>
      </dd>
    </div>
  )
}

/** One line of the coverage history chart, as SVG points (x: days, y: percent up to the chart's top). */
function line(days: CoverageHistory['days'], pick: (coverage: Coverage) => number, top: number): [number, number][] {
  const step = days.length > 1 ? 100 / (days.length - 1) : 0
  return days.flatMap((point, index): [number, number][] =>
    point.coverage ? [[index * step, 40 - (pick(point.coverage) / top) * 40]] : [],
  )
}

/** The coverage history drawn as lines (decorative: the table below says the same). */
function HistoryChart({ history }: { history: CoverageHistory }) {
  const t = useTranslations('Progress')
  const values = history.days.flatMap((point) => (point.coverage ? [point.coverage.seen.spoken, point.coverage.seen.written] : []))
  const top = Math.max(1, ...values)
  const series = [
    ['text-brand-700 dark:text-brand-300', '', (coverage: Coverage) => coverage.seen.spoken, t('seenSpokenColumn')],
    ['text-brand-700 dark:text-brand-300', '3 2', (coverage: Coverage) => coverage.learnt.spoken, t('learntSpokenColumn')],
    ['text-accent-600 dark:text-accent-300', '', (coverage: Coverage) => coverage.seen.written, t('seenWrittenColumn')],
    ['text-accent-600 dark:text-accent-300', '3 2', (coverage: Coverage) => coverage.learnt.written, t('learntWrittenColumn')],
  ] as const

  return (
    <div aria-hidden="true" className="mt-4">
      <svg
        className="h-40 w-full overflow-visible rounded-xl border border-border bg-surface-muted"
        preserveAspectRatio="none"
        viewBox="0 -2 100 44"
      >
        {series.map(([color, dash, pick, label]) => {
          const points = line(history.days, pick, top)
          const last = points.at(-1)
          return (
            <g className={color} key={label}>
              <polyline
                fill="none"
                points={points.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ')}
                stroke="currentColor"
                strokeDasharray={dash || undefined}
                strokeWidth="1.5"
                vectorEffect="non-scaling-stroke"
              />
              {/* The latest value as a dot: a zero-length round-capped line stays round however the chart stretches. */}
              {last ? (
                <line
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeWidth="6"
                  vectorEffect="non-scaling-stroke"
                  x1={last[0]}
                  x2={last[0]}
                  y1={last[1]}
                  y2={last[1]}
                />
              ) : null}
            </g>
          )
        })}
      </svg>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {series.map(([color, dash, , label]) => (
          <li className="inline-flex items-center gap-2" key={label}>
            <svg className={`h-2 w-6 ${color}`} viewBox="0 0 24 4">
              <line stroke="currentColor" strokeDasharray={dash || undefined} strokeWidth="2" x1="0" x2="24" y1="2" y2="2" />
            </svg>
            {label}
          </li>
        ))}
      </ul>
    </div>
  )
}

function CoverageSection({ coverage, history }: { coverage: Coverage | null; history: CoverageHistory | null }) {
  const historyID = useId()
  const t = useTranslations('Progress')
  const percent = usePercent()
  const day = useDay()

  return (
    <Section icon={<Gauge aria-hidden="true" size={22} />} id="coverage" title={t('coverageTitle')}>
      {coverage ? (
        <>
          <p className="mt-3 leading-7 text-muted">{t('coverageIntro')}</p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {(
              [
                ['spoken', t('coverageSpoken'), coverage.seen.spoken, coverage.learnt.spoken],
                ['written', t('coverageWritten'), coverage.seen.written, coverage.learnt.written],
              ] as const
            ).map(([medium, title, seen, learnt]) => (
              <div
                className="rounded-xl border border-border bg-surface-muted/60 p-4"
                data-testid={`progress-coverage-${medium}`}
                key={medium}
              >
                <h3 className="font-semibold text-foreground">{title}</h3>
                <dl className="mt-3 grid grid-cols-2 gap-4">
                  <Share label={t('seen')} value={seen} />
                  <Share label={t('learnt')} value={learnt} />
                </dl>
              </div>
            ))}
          </div>
          {history ? (
            <div className="mt-6" data-testid="progress-coverage-history">
              <h3 className="font-semibold text-foreground">{t('historyTitle')}</h3>
              <p className="mt-1 text-sm text-muted">{t('historyNote')}</p>
              <HistoryChart history={history} />
              <details className="mt-4">
                <summary className="cursor-pointer text-sm font-semibold text-foreground">{t('historyTable')}</summary>
                <ScrollRegion className="mt-3" labelledBy={historyID}>
                  <table className={tableStyles}>
                    <caption className="sr-only" id={historyID}>{t('historyCaption')}</caption>
                    <thead>
                      <tr>
                        <th className={headStyles} scope="col">{t('dayColumn')}</th>
                        <th className={headStyles} scope="col">{t('seenSpokenColumn')}</th>
                        <th className={headStyles} scope="col">{t('learntSpokenColumn')}</th>
                        <th className={headStyles} scope="col">{t('seenWrittenColumn')}</th>
                        <th className={headStyles} scope="col">{t('learntWrittenColumn')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.snapshots.map((snapshot) => (
                        <tr key={snapshot.day}>
                          <th className={cellStyles} scope="row">{day(snapshot.day)}</th>
                          <td className={cellStyles}>{percent(snapshot.coverage.seen.spoken)}</td>
                          <td className={cellStyles}>{percent(snapshot.coverage.learnt.spoken)}</td>
                          <td className={cellStyles}>{percent(snapshot.coverage.seen.written)}</td>
                          <td className={cellStyles}>{percent(snapshot.coverage.learnt.written)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ScrollRegion>
              </details>
            </div>
          ) : null}
        </>
      ) : (
        <p className="mt-3 leading-7 text-muted" data-testid="progress-coverage-off">
          {t('coverageOff')}{' '}
          <Link className={linkStyles} href="/settings">
            {t('learningOptions')}
          </Link>
          .
        </p>
      )}
    </Section>
  )
}

/** A count on each day: as bars (decorative) and as a table that says the same. */
function PerDay({
  caption,
  column,
  days,
  note,
  summary,
}: {
  caption: string
  column: string
  days: { count: number; day: Day }[]
  note: string
  summary: string
}) {
  const dayID = useId()
  const t = useTranslations('Progress')
  const format = useFormatter()
  const day = useDay()
  const most = Math.max(1, ...days.map((entry) => entry.count))

  return (
    <>
      <div aria-hidden="true" className="mt-5 flex h-28 items-end gap-1 rounded-xl border border-border bg-surface-muted p-2">
        {days.map((entry) => (
          <span
            className="block flex-1 rounded-t bg-brand-700 dark:bg-brand-300"
            key={entry.day}
            style={{ height: `${entry.count === 0 ? 2 : Math.max(6, (entry.count / most) * 100)}%`, opacity: entry.count === 0 ? 0.25 : 1 }}
          />
        ))}
      </div>
      <p className="mt-3 text-sm leading-6 text-muted">{note}</p>
      <details className="mt-4">
        <summary className="cursor-pointer text-sm font-semibold text-foreground">{summary}</summary>
        <ScrollRegion className="mt-3" labelledBy={dayID}>
          <table className={tableStyles}>
            <caption className="sr-only" id={dayID}>{caption}</caption>
            <thead>
              <tr>
                <th className={headStyles} scope="col">{t('dayColumn')}</th>
                <th className={headStyles} scope="col">{column}</th>
              </tr>
            </thead>
            <tbody>
              {days.map((entry) => (
                <tr key={entry.day}>
                  <th className={cellStyles} scope="row">{day(entry.day)}</th>
                  <td className={cellStyles}>{format.number(entry.count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      </details>
    </>
  )
}

function Reviews({ reviews }: { reviews: ProgressView['reviews'] }) {
  const t = useTranslations('Progress')

  return (
    <Section icon={<Repeat aria-hidden="true" size={22} />} id="reviews" title={t('reviewsTitle')}>
      <div className="mt-4 flex flex-wrap gap-x-8 gap-y-2">
        <p className="inline-flex items-center gap-2 font-display text-2xl font-semibold text-foreground" data-testid="progress-streak">
          <Flame aria-hidden="true" className="text-accent-600 dark:text-accent-300" size={22} />
          {t('streak', { count: reviews.streak })}
        </p>
        <p className="self-end text-muted" data-testid="progress-reviews-total">
          {t('reviewsTotal', { count: reviews.total })}
        </p>
      </div>
      <PerDay
        caption={t('reviewsCaption')}
        column={t('reviewsColumn')}
        days={reviews.days.map((entry) => ({ count: entry.reviews, day: entry.day }))}
        note={t('dayNote')}
        summary={t('reviewsTable')}
      />
    </Section>
  )
}

/** Sentences shadowed (#87): no part of the reviews or the streak. */
function Shadowing({ shadowing }: { shadowing: ProgressView['shadowing'] }) {
  const t = useTranslations('Progress')

  return (
    <Section icon={<AudioLines aria-hidden="true" size={22} />} id="shadowing" title={t('shadowingTitle')}>
      <p className="mt-3 leading-7 text-muted">{t('shadowingIntro')}</p>
      <p className="mt-4 font-display text-2xl font-semibold text-foreground" data-testid="progress-shadowing-total">
        {t('shadowingTotal', { count: shadowing.total })}
      </p>
      <PerDay
        caption={t('shadowingCaption')}
        column={t('shadowingColumn')}
        days={shadowing.days.map((entry) => ({ count: entry.sentences, day: entry.day }))}
        note={t('shadowingNote')}
        summary={t('shadowingTable')}
      />
      <p className="mt-3">
        <ShadowingLink className={linkStyles}>{t('shadowingLink')}</ShadowingLink>
      </p>
    </Section>
  )
}

function Batches({ batches }: { batches: ProgressView['batches'] }) {
  const batchesID = useId()
  const t = useTranslations('Progress')
  const format = useFormatter()

  return (
    <Section icon={<Layers aria-hidden="true" size={22} />} id="batches" title={t('batchesTitle')}>
      <p className="mt-3 leading-7 text-muted">{t('batchesIntro')}</p>
      <ScrollRegion className="mt-4" labelledBy={batchesID}>
        <table className={tableStyles}>
          <caption className="sr-only" id={batchesID}>{t('batchesCaption')}</caption>
          <thead>
            <tr>
              <th className={headStyles} scope="col">{t('batchColumn')}</th>
              <th className={headStyles} scope="col">{t('inVocabularyColumn')}</th>
              <th className={headStyles} scope="col">{t('learntColumn')}</th>
            </tr>
          </thead>
          <tbody>
            {batches.map((batch) => (
              <tr data-testid={`progress-batch-${batch.batch}`} key={batch.batch}>
                <th className={cellStyles} scope="row">
                  <Link className={linkStyles} href={`/batches/${batch.batch}`}>
                    {t('batchName', { batch: batch.batch })}
                  </Link>
                </th>
                <td className={cellStyles}>{t('fraction', { count: batch.inVocabulary, total: batch.total })}</td>
                <td className={cellStyles}>{format.number(batch.learnt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    </Section>
  )
}

function CefrLevels({ levels }: { levels: ProgressView['cefrLevels'] }) {
  const levelsID = useId()
  const t = useTranslations('Progress')
  const format = useFormatter()

  return (
    <Section icon={<Signal aria-hidden="true" size={22} />} id="cefr" title={t('cefrTitle')}>
      <p className="mt-3 leading-7 text-muted">{t('cefrIntro')}</p>
      <ScrollRegion className="mt-4" labelledBy={levelsID}>
        <table className={tableStyles}>
          <caption className="sr-only" id={levelsID}>{t('cefrCaption')}</caption>
          <thead>
            <tr>
              <th className={headStyles} scope="col">{t('levelColumn')}</th>
              <th className={headStyles} scope="col">{t('inVocabularyColumn')}</th>
              <th className={headStyles} scope="col">{t('shareColumn')}</th>
            </tr>
          </thead>
          <tbody>
            {levels.map((level) => (
              <tr data-testid={`progress-cefr-${level.level}`} key={level.level}>
                <th className={cellStyles} scope="row">{level.level}</th>
                <td className={cellStyles}>{t('fraction', { count: level.inVocabulary, total: level.total })}</td>
                <td className={cellStyles}>
                  {format.number(level.total === 0 ? 0 : level.inVocabulary / level.total, {
                    maximumFractionDigits: 1,
                    style: 'percent',
                  })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    </Section>
  )
}

function Grammar({ grammar }: { grammar: ProgressView['grammar'] }) {
  const t = useTranslations('Progress')

  return (
    <Section icon={<NotebookPen aria-hidden="true" size={22} />} id="grammar" title={t('grammarTitle')}>
      <p className="mt-4 font-display text-2xl font-semibold text-foreground">
        <span data-testid="progress-grammar-ready">{t('grammarReady', grammar)}</span>
        {' · '}
        <span data-testid="progress-grammar-done">{t('grammarDone', grammar)}</span>
      </p>
      <p className="mt-3 text-sm leading-6 text-muted">{t('grammarNote')}</p>
      <p className="mt-3">
        <Link className={linkStyles} href="/grammar">
          {t('grammarLink')}
        </Link>
      </p>
    </Section>
  )
}

function Sentences({ comprehensible }: { comprehensible: ProgressView['comprehensible'] }) {
  const t = useTranslations('Progress')
  const format = useFormatter()

  return (
    <Section icon={<BookOpenText aria-hidden="true" size={22} />} id="sentences" title={t('sentencesTitle')}>
      <p className="mt-3 leading-7 text-muted">{t('sentencesIntro')}</p>
      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        {(
          [
            ['examples', t('sentencesExamples'), comprehensible.examples],
            ['reading', t('sentencesReading'), comprehensible.reading],
          ] as const
        ).map(([kind, label, count]) => (
          <div
            className="rounded-xl border border-border bg-surface-muted px-4 py-3"
            data-testid={`progress-comprehensible-${kind}`}
            key={kind}
          >
            <dt className="text-sm font-semibold text-muted">{label}</dt>
            <dd className="mt-1 font-display text-2xl font-semibold text-foreground">{format.number(count)}</dd>
          </div>
        ))}
      </dl>
    </Section>
  )
}

/**
 * The progress view (#40): every figure from the learning engine, each also
 * as text or a table, so the page reads without its charts and without
 * JavaScript. A visitor (`progress` null) is asked to sign in.
 */
export function ProgressPageContent({ progress }: { progress: null | ProgressView }) {
  const t = useTranslations('Progress')

  return (
    <PageContainer className="flex-1 py-12 sm:py-16" size="narrow">
      <div className="mx-auto max-w-3xl" data-testid="progress-page">
        {progress ? (
          <>
            <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">{t('title')}</h1>
            <p className="mt-3 text-base leading-7 text-muted">{t('intro')}</p>
            <Vocabulary vocabulary={progress.vocabulary} />
            <CoverageSection coverage={progress.coverage} history={progress.coverageHistory} />
            <Reviews reviews={progress.reviews} />
            <Shadowing shadowing={progress.shadowing} />
            <Batches batches={progress.batches} />
            <CefrLevels levels={progress.cefrLevels} />
            <Grammar grammar={progress.grammar} />
            <Sentences comprehensible={progress.comprehensible} />
          </>
        ) : (
          <>
            <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              {t('visitorTitle')}
            </h1>
            <p className="mt-4 leading-7 text-muted" data-testid="progress-signin-prompt">
              <LogIn aria-hidden="true" className="mr-2 inline" size={16} />
              {t('visitorPrompt')}{' '}
              <Link className={linkStyles} href="/login">
                {t('signin')}
              </Link>
              <WhenSignupOpen>
                {' '}
                {t('or')} <SignupLink className={linkStyles}>{t('signup')}</SignupLink>
              </WhenSignupOpen>
            </p>
          </>
        )}
      </div>
    </PageContainer>
  )
}
