import { useFormatter, useTranslations } from 'next-intl'

import { buttonStyles, Card } from '@/components/ui'
import { examParts, type ExamPart } from '@/features/exam/parts'
import { Link } from '@/features/i18n/navigation'
import { CheckedItemCard } from '../item-tasks/checked-item'
import { LevelsTable } from '../results/levels-table'
import { LetterToRate } from './letter-to-rate'
import { PointsForm } from './points-form'
import type { MockResultView } from './types'

/**
 * A closed mock exam (#151): the result in the official form, what is still open, then every item with the answer given,
 * the right one, why and the sentence that proves it, and the letter beside the model letter.
 */
export function MockResult({ result }: { result: MockResultView }) {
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
        <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">{t('title')}</h1>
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

      {schreiben.kind === 'open' || schreiben.kind === 'typed' || schreiben.kind === 'not-written' ? <PointsForm area="schreiben" mock={id} points={schreiben.kind === 'typed' ? schreiben.points : null} /> : null}
      {result.hasSprechen && result.sprechen === null ? (
        <Card className="space-y-3 p-4">
          <p className="leading-7">{speaking('linkIntro')}</p>
          <Link className={buttonStyles({ className: 'w-full', size: 'lg' })} href={`/exam/mock/${id}/speaking`}>{speaking('link')}</Link>
        </Card>
      ) : null}
      <PointsForm area="sprechen" mock={id} points={result.sprechen} />

      <section aria-labelledby="review-title" className="space-y-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-foreground" id="review-title">{t('reviewTitle')}</h2>
          <p className="mt-1 leading-7 text-muted">{t('reviewIntro')}</p>
        </div>
        {parts.map((part) => (
          <section aria-labelledby={`review-${part}`} className="space-y-3" key={part}>
            <h3 className="text-lg font-semibold text-foreground" id={`review-${part}`} lang="de">{examParts[part].label}</h3>
            {items.filter((item) => item.part === part).map((item) => (
              <CheckedItemCard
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
        <Link className={buttonStyles({ size: 'lg', variant: 'secondary' })} href="/exam/results">{t('toResults')}</Link>
      </div>
    </div>
  )
}
