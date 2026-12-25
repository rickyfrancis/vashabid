import { useFormatter, useTranslations } from 'next-intl'

import { buttonStyles, Card } from '@/components/ui'
import { examParts, type ExamPart } from '@/features/exam/parts'
import { Link } from '@/features/i18n/navigation'
import { CheckedItemCard } from '../item-tasks/checked-item'
import { LevelsTable } from '../results/levels-table'
import { GradeAgainForm } from './grade-again-form'
import { LetterToRate } from './letter-to-rate'
import { PointsForm } from './points-form'
import { ALONE_MAX, spokenPartMax } from './rules'
import type { MockResultView, SprechenAlone } from './types'
import { examPath } from '@/features/exams/paths'

/**
 * A closed mock exam (#151): the result in the official form, what is still open, then every item with the answer given,
 * the right one, why and the sentence that proves it, and the letter beside the model letter.
 */
export function MockResult({ Item = CheckedItemCard, result, withTitle = true }: {
  /** How one reviewed item is shown: the new design has its own (#177). */
  Item?: typeof CheckedItemCard
  result: MockResultView
  /** False where the page's bar names it already. */
  withTitle?: boolean
}) {
  const t = useTranslations('ExamMock.result')
  const speaking = useTranslations('ExamMock.speaking')
  const reading = useTranslations('ExamReading')
  const format = useFormatter()
  const { form, id, isWhole, items, letter, points, schreiben } = result
  const parts = [...new Set(items.map(({ part }) => part))] as ExamPart[]
  const openWhy = { failed: 'gradingFailed', 'no-ai': 'typeIn', paper: 'paper' } as const
  const schreibenOpen = schreiben.kind === 'grading' ? t('grading') : schreiben.kind === 'open' ? t(openWhy[schreiben.why]) : undefined

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <p className="text-sm font-semibold text-muted" lang="de">{form.title}</p>
        {withTitle ? <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">{t('title')}</h1> : null}
        <p className="text-sm text-muted">{format.dateTime(new Date(`${result.day}T00:00:00.000Z`), { dateStyle: 'long', timeZone: 'UTC' })}</p>
        {result.attemptNumber > 1 ? <p>{t('repetition')}</p> : null}
      </div>

      <Card aria-labelledby={`mock-${id}`} className="space-y-4 p-4" role="region">
        <h2 className="text-lg font-semibold text-foreground" id={`mock-${id}`}>{t('levelsTitle')}</h2>
        {isWhole && result.result ? (
          <LevelsTable id={`mock-${id}`} open={{ schreiben: schreibenOpen, sprechen: t('sprechenOpen') }} result={result.result} />
        ) : (
          <div className="space-y-2">
            <p>{t('notWhole')}</p>
            <p className="tabular-nums">{t('hoerenLesenPoints', { max: points.hoerenLesenMax, points: points['hoeren-lesen'] ?? 0 })}</p>
          </div>
        )}
        <p className="text-sm text-muted">{t('unofficial')}</p>
      </Card>

      {schreiben.kind === 'open' && schreiben.why === 'failed' ? <GradeAgainForm mock={id} /> : null}
      {/* Not over a grade, and not for a letter never written: that has 0 (#151). */}
      {schreiben.kind === 'open' || schreiben.kind === 'typed' ? <PointsForm area="schreiben" mock={id} points={schreiben.kind === 'typed' ? schreiben.points : null} /> : null}
      {result.hasSprechen && result.sprechen === null ? (
        <Card className="space-y-3 p-4">
          <p className="leading-7">{speaking('openIntro')}</p>
          <Link className={buttonStyles({ className: 'w-full', size: 'lg' })} href={examPath('dtz-b1', 'mock', id, 'speaking')}>{speaking('open')}</Link>
        </Card>
      ) : null}
      {/* Sprechen's points come from the sheet of its criteria only, as the issue asks: no total typed in instead. */}
      {result.hasSprechen && result.sprechen !== null ? (
        <Link className="font-semibold text-brand-700 underline underline-offset-4 dark:text-brand-300" href={examPath('dtz-b1', 'mock', id, 'speaking')}>{t('sprechenAgain')}</Link>
      ) : null}
      {result.alone?.parts.some(({ state }) => state !== 'not-begun') ? <AloneSummary alone={result.alone} hasPoints={result.sprechen !== null} /> : null}

      <section aria-labelledby="review-title" className="space-y-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-foreground" id="review-title">{t('reviewTitle')}</h2>
          <p className="mt-1 leading-7 text-muted">{result.withheld ? t('withheld') : t('reviewIntro')}</p>
        </div>
        {parts.map((part) => (
          <section aria-labelledby={`review-${part}`} className="space-y-3" key={part}>
            <h3 className="text-lg font-semibold text-foreground" id={`review-${part}`} lang="de">{examParts[part].label}</h3>
            {items.filter((item) => item.part === part).map((item) => (
              <Item
                checked={item}
                item={item.item}
                key={item.number}
                proof={item.proof}
                targets={item.targets.length > 0 ? { labels: item.targets, none: part === 'lesen-2' ? reading('noAdFits') : undefined } : undefined}
              />
            ))}
          </section>
        ))}
      </section>

      {letter ? (
        <section aria-labelledby="letter-title" className="space-y-3">
          <h2 className="font-display text-2xl font-semibold text-foreground" id="letter-title">{t('letterTitle')}</h2>
          <Card className="space-y-2 p-4">
            <p className="font-semibold text-foreground" lang="de">{letter.task.situation}</p>
            <p className="whitespace-pre-wrap leading-7" lang="de">{letter.text || t('emptyLetter')}</p>
          </Card>
          {letter.model ? (
            <details className="rounded-xl border border-border px-4">
              <summary className="cursor-pointer py-3 font-semibold text-brand-700 dark:text-brand-300">{t('modelTitle')}</summary>
              <p className="whitespace-pre-wrap pb-4 leading-7" lang="de">{letter.model.text}</p>
            </details>
          ) : null}
          <LetterToRate hasGrade={schreiben.kind === 'graded' && schreiben.byAi} mock={id} />
        </section>
      ) : null}

      <div className="grid gap-2">
        <Link className={buttonStyles({ size: 'lg', variant: 'secondary' })} href={examPath('dtz-b1', 'results')}>{t('toResults')}</Link>
      </div>
    </div>
  )
}

/** Sprechen alone (#151): how far parts 1 and 2 are, their points by AI, and what Sprechen's points still need. */
function AloneSummary({ alone, hasPoints }: { alone: SprechenAlone; hasPoints: boolean }) {
  const t = useTranslations('ExamMock.result')
  const speaking = useTranslations('ExamMock.speaking')
  return (
    <Card aria-labelledby="alone-title" className="space-y-3 p-4" role="region">
      <h2 className="text-lg font-semibold text-foreground" id="alone-title">{t('aloneTitle')}</h2>
      <ul className="space-y-1">
        {alone.parts.map(({ part, points, state }) => (
          <li key={part}>
            <span className="font-semibold" lang="de">{examParts[part].label}</span>: {speaking(`states.${state}`, { max: spokenPartMax[part], points: points ?? 0 })}
          </li>
        ))}
      </ul>
      {alone.points !== null ? <p className="font-semibold tabular-nums">{t('alonePoints', { max: ALONE_MAX, points: alone.points })}</p> : null}
      {hasPoints ? null : <p className="leading-7">{t('aloneMissing')}</p>}
    </Card>
  )
}
