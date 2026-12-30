import { useFormatter, useTranslations } from 'next-intl'
import { useId } from 'react'

import { buttonStyles, Card } from '@/components/ui'
import { examParts, type ExamPart } from '@/features/exam/parts'
import { levelAreaPoints } from '@/features/exam/scoring'
import { examPath } from '@/features/exams/paths'
import { Link } from '@/features/i18n/navigation'
import { ENOUGH_OF_TEIL, weakestOf, type TeilOverTime, type TeilPoint } from '../over-time'
import { toldOfTries } from '../first-tries'
import { partsSummary } from '../parts-summary'
import type { SheetPart } from '../table'
import type { ListedSheet, SheetResults } from '../types'
import { SheetLink } from './sheet-link'

/** A day as the list writes it, the same on every computer. */
function useDay() {
  const format = useFormatter()
  return (day: string) => format.dateTime(new Date(`${day}T00:00:00.000Z`), { dateStyle: 'medium', timeZone: 'UTC' })
}

/** Rounded down, as the score is: a share never says more than there is. */
const percentOf = (right: number, total: number) => Math.floor((right * 100) / total)

/** The practice tasks of Hören and Lesen, in the order Practise offers them. */
export type PracticeTasks = readonly { id: number; part: ExamPart }[]

/** Where the practice of a Teil begins: its next task, or Practise where the site has none. */
const practiceOf = (part: SheetPart, tasks: PracticeTasks) => {
  const next = tasks.find((task) => task.part === part)
  return next ? examPath('dtz-b1', 'practise', part.startsWith('hoeren') ? 'listening' : 'reading', next.id) : examPath('dtz-b1', 'practise')
}

/**
 * The answer sheets on the Results page (#259), in both designs: the finished ones, and how each Teil went over time.
 * Nothing at all before the first sheet is finished.
 */
export function SheetResultsSection({ results: { sheets, teile }, tasks }: { results: SheetResults; tasks: PracticeTasks }) {
  const t = useTranslations('ExamSheets.results')
  const listId = useId()
  const overId = useId()
  if (sheets.length === 0) return null
  const names = new Map(sheets.map(({ id, test }) => [id, test.name]))
  return (
    <>
      <section aria-labelledby={listId} className="space-y-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-foreground" id={listId}>{t('title')}</h2>
          <p className="mt-1 leading-7 text-muted">{t('intro')}</p>
        </div>
        <Card className="px-4">
          <ul aria-labelledby={listId} className="divide-y divide-border">
            {sheets.map((sheet) => <SheetRow key={sheet.id} sheet={sheet} />)}
          </ul>
        </Card>
      </section>
      {/* Of Hören and Lesen: nothing where only letters are done. */}
      {teile.length > 0 ? (
        <section aria-labelledby={overId} className="space-y-3">
          <div>
            <h2 className="font-display text-2xl font-semibold text-foreground" id={overId}>{t('overTimeTitle')}</h2>
            <p className="mt-1 leading-7 text-muted">{t('overTimeIntro')}</p>
          </div>
          <Weakest tasks={tasks} teile={teile} />
          <div className="grid gap-3 sm:grid-cols-2">
            {teile.map((teil) => <TeilCard key={teil.part} names={names} teil={teil} />)}
          </div>
        </section>
      ) : null}
    </>
  )
}

function SheetRow({ sheet: { day, firstParts, id, leftOut, letter, parts, right, schreiben, test, total } }: { sheet: ListedSheet }) {
  const t = useTranslations('ExamSheets.results')
  const score = useTranslations('ExamSheets.score')
  const dayOf = useDay()
  const points = schreiben?.points ?? null
  const { isLetterCounted, told } = toldOfTries(parts, firstParts, schreiben?.first ?? null, points !== null)
  // Done before in part: what counts is named, under the rest, where a long row of it has room.
  const isPartly = !leftOut && told === 'partly'
  const status = leftOut ? 'leftOut' : told === 'partly' ? null : told
  return (
    <li>
      <SheetLink className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3" href={examPath('dtz-b1', 'practise', 'sheets', id)}>
        <span className="min-w-0">
          <span className="block font-semibold text-foreground underline underline-offset-4 [overflow-wrap:anywhere]">{test.name}</span>
          <span className="block text-sm text-muted">
            {dayOf(day)} · <span lang="de">{partsSummary(parts, letter)}</span>
          </span>
          {isPartly ? <span className="block text-sm text-foreground">{t.rich('counted', { de: (chunks) => <span lang="de">{chunks}</span>, parts: partsSummary(firstParts, isLetterCounted) })}</span> : null}
        </span>
        {/* At the right edge also where a narrow screen puts it under the rest. */}
        <span className="ml-auto text-right">
          {/* Schreiben's points stand beside those of Hören and Lesen and are never added to them. */}
          {total > 0 ? <span className="block tabular-nums">{t('points', { right, total })}</span> : null}
          {points === null ? null : <span className="block tabular-nums">{score('writing', { max: levelAreaPoints.schreiben.max, points })}</span>}
          {status ? <span className="block text-sm text-muted">{t(status)}</span> : null}
        </span>
      </SheetLink>
    </li>
  )
}

/** The weakest Teil of late, with what that rests on and the way to practise it; else why none is named. */
function Weakest({ tasks, teile }: { tasks: PracticeTasks; teile: TeilOverTime[] }) {
  const t = useTranslations('ExamSheets.results')
  const titleId = useId()
  const weakest = weakestOf(teile)
  if (!weakest) {
    const isEnough = teile.some(({ ofLate }) => ofLate !== null)
    return <p>{isEnough ? t('noWeak') : t('noneEnough', { count: ENOUGH_OF_TEIL })}</p>
  }
  const { ofLate: { right, total }, part } = weakest
  const name = examParts[part].label
  return (
    <Card aria-labelledby={titleId} className="space-y-2 p-4" role="region">
      <h3 className="text-lg font-semibold text-foreground" id={titleId}>
        {t.rich('weakest', { de: (chunks) => <span lang="de">{chunks}</span>, part: name })}
      </h3>
      <p>{t('basedOn', { percent: percentOf(right, total), right, total })}</p>
      <Link className={buttonStyles({ size: 'lg' })} href={practiceOf(part, tasks)}>
        {t('practise', { part: name })}
      </Link>
    </Card>
  )
}

const WIDTH = 320
const HEIGHT = 100
const PAD = 8
const { B1, max } = levelAreaPoints['hoeren-lesen']

/**
 * The share of right answers of one Teil, sheet by sheet, with the B1 line. One series, told apart from the line by its
 * dots and solid stroke, so colour carries nothing. The table says the same in words.
 */
function TeilChart({ label, points }: { label: string; points: TeilPoint[] }) {
  const dayOf = useDay()
  const t = useTranslations('ExamSheets.results')
  const x = (index: number) => PAD + (points.length === 1 ? (WIDTH - 2 * PAD) / 2 : (index * (WIDTH - 2 * PAD)) / (points.length - 1))
  const y = (share: number) => HEIGHT - PAD - share * (HEIGHT - 2 * PAD)
  return (
    <svg aria-label={label} className="h-auto w-full text-brand-700 dark:text-brand-300" role="img" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
      <line className="stroke-border-strong" strokeDasharray="4 4" x1={0} x2={WIDTH} y1={y(B1 / max)} y2={y(B1 / max)} />
      <text className="fill-muted text-[10px]" textAnchor="end" x={WIDTH - 2} y={y(B1 / max) - 3}>B1</text>
      {points.length > 1 ? <polyline fill="none" points={points.map(({ right, total }, index) => `${x(index)},${y(right / total)}`).join(' ')} stroke="currentColor" strokeWidth={2} /> : null}
      {points.map(({ day, right, sheet, total }, index) => (
        <circle cx={x(index)} cy={y(right / total)} fill="currentColor" key={sheet} r={4} stroke="var(--surface)" strokeWidth={2}>
          <title>{`${dayOf(day)}: ${t('points', { right, total })}`}</title>
        </circle>
      ))}
    </svg>
  )
}

function TeilCard({ names, teil: { ofLate, part, points } }: { names: Map<number, string>; teil: TeilOverTime }) {
  const t = useTranslations('ExamSheets.results')
  const dayOf = useDay()
  const titleId = useId()
  const name = examParts[part].label
  const latest = points.at(-1)!
  return (
    <Card aria-labelledby={titleId} className="min-w-0 space-y-2 p-4" role="region">
      <h3 className="font-semibold text-foreground" id={titleId} lang="de">{name}</h3>
      <p className={ofLate ? 'tabular-nums' : 'text-sm text-muted'}>
        {ofLate ? t('ofLate', { percent: percentOf(ofLate.right, ofLate.total), right: ofLate.right, total: ofLate.total }) : t('notEnough', { count: ENOUGH_OF_TEIL })}
      </p>
      <TeilChart label={t('chart', { count: points.length, part: name, percent: percentOf(latest.right, latest.total) })} points={points} />
      <details>
        <summary className="cursor-pointer py-2 text-sm font-semibold text-brand-700 dark:text-brand-300">{t('table')}</summary>
        <table aria-labelledby={titleId} className="w-full text-left text-sm">
          <thead>
            <tr>
              <th scope="col">{t('day')}</th>
              <th className="pl-2" scope="col">{t('test')}</th>
              <th className="pl-2 text-right" scope="col">{t('result')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {points.map(({ day, right, sheet, total }) => (
              <tr key={sheet}>
                <td className="py-1">{dayOf(day)}</td>
                <td className="py-1 pl-2 [overflow-wrap:anywhere]">{names.get(sheet)}</td>
                <td className="py-1 pl-2 text-right tabular-nums">{t('resultOf', { percent: percentOf(right, total), right, total })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </Card>
  )
}
