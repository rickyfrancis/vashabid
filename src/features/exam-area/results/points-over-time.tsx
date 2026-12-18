import { useFormatter, useTranslations } from 'next-intl'

import { Card } from '@/components/ui'
import { levelAreas, type LevelArea } from '@/features/exam/parts'
import { levelAreaPoints } from '@/features/exam/scoring'
import type { StoredPaper } from '../attempts-repository'
import type { MockListed } from '../mock/types'
import { germanAreaNames } from './paper-form-values'

/** One result of an area: of a practice exam on paper, or of a mock exam, which is a repeat if the form was taken before. */
export interface PointsAt {
  day: string
  kind: 'mock' | 'paper' | 'repeat'
  name: string
  points: number
}

/**
 * The points of each area over time, the oldest first (#151). Mocks of a shortened form give no points of an area, and a
 * repeated form is kept apart: only a first attempt tells how ready one is.
 */
export function pointsOverTime(papers: readonly StoredPaper[], mocks: readonly MockListed[], unnamed: string): Record<LevelArea, PointsAt[]> {
  const all = [
    ...papers.map((paper) => ({ day: paper.day, id: paper.id, kind: 'paper' as const, name: paper.name ?? unnamed, points: paper.points })),
    ...mocks.filter(({ isWhole }) => isWhole).map((mock) => ({ day: mock.day, id: mock.id, kind: mock.attemptNumber > 1 ? ('repeat' as const) : ('mock' as const), name: mock.form.title, points: mock.points })),
  ].sort((a, b) => a.day.localeCompare(b.day) || a.id - b.id)
  return Object.fromEntries(
    levelAreas.map((area) => [area, all.flatMap(({ day, kind, name, points }) => (points[area] === null ? [] : [{ day, kind, name, points: points[area] }]))]),
  ) as Record<LevelArea, PointsAt[]>
}

const WIDTH = 320
const HEIGHT = 120
const PAD = 8

/** Each area's points over time, with the lines of A2 and B1. The drawing is for the eye; a table says the same. */
export function PointsOverTime({ mocks, papers }: { mocks: readonly MockListed[]; papers: readonly StoredPaper[] }) {
  const t = useTranslations('ExamArea.results')
  const format = useFormatter()
  const series = pointsOverTime(papers, mocks, t('unnamed'))
  if (levelAreas.every((area) => series[area].length < 2)) return null

  return (
    <section aria-labelledby="over-time-title" className="space-y-3">
      <div>
        <h2 className="font-display text-2xl font-semibold text-foreground" id="over-time-title">{t('overTimeTitle')}</h2>
        <p className="mt-1 leading-7 text-muted">{t('overTimeIntro')}</p>
      </div>
      {levelAreas.map((area) => {
        const points = series[area]
        if (points.length === 0) return null
        const { A2, B1, max } = levelAreaPoints[area]
        const x = (index: number) => PAD + (points.length === 1 ? (WIDTH - 2 * PAD) / 2 : (index * (WIDTH - 2 * PAD)) / (points.length - 1))
        const y = (value: number) => HEIGHT - PAD - (value / max) * (HEIGHT - 2 * PAD)
        const counted = points.map((each, index) => ({ ...each, index })).filter(({ kind }) => kind !== 'repeat')
        const titleId = `over-time-${area}`
        return (
          <Card aria-labelledby={titleId} className="space-y-2 p-4" key={area} role="region">
            <h3 className="font-semibold text-foreground" id={titleId}>
              {t(`areas.${area}`)} <span className="text-sm font-normal text-muted" lang="de">{germanAreaNames[area]}</span>
            </h3>
            <svg aria-hidden="true" className="h-auto w-full text-brand-700 dark:text-brand-300" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
              {([['A2', A2], ['B1', B1]] as const).map(([level, line]) => (
                <g key={level}>
                  <line className="stroke-border-strong" strokeDasharray="4 4" x1={0} x2={WIDTH} y1={y(line)} y2={y(line)} />
                  <text className="fill-muted text-[10px]" x={WIDTH - 2} y={y(line) - 3} textAnchor="end">{level}</text>
                </g>
              ))}
              {counted.length > 1 ? <polyline fill="none" points={counted.map(({ index, points: value }) => `${x(index)},${y(value)}`).join(' ')} stroke="currentColor" strokeWidth={2} /> : null}
              {points.map(({ kind, points: value }, index) => (
                <circle cx={x(index)} cy={y(value)} fill={kind === 'repeat' ? 'var(--color-surface, white)' : 'currentColor'} key={index} r={4} stroke="currentColor" strokeWidth={2} />
              ))}
            </svg>
            <p className="text-sm text-muted">{t('passLines', { a2: A2, b1: B1 })}</p>
            <details>
              <summary className="cursor-pointer py-2 text-sm font-semibold text-brand-700 dark:text-brand-300">{t('overTimeTable')}</summary>
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th scope="col">{t('day')}</th>
                    <th scope="col">{t('exam')}</th>
                    <th className="text-right" scope="col">{t('pointsTitle')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {points.map(({ day, kind, name, points: value }, index) => (
                    <tr key={index}>
                      <td className="py-1">{format.dateTime(new Date(`${day}T00:00:00.000Z`), { dateStyle: 'medium', timeZone: 'UTC' })}</td>
                      <td className="py-1">
                        <span lang={kind === 'paper' ? undefined : 'de'}>{name}</span>
                        {kind === 'paper' ? null : <span className="ml-1 text-muted">({t(kind === 'repeat' ? 'repetition' : 'mock')})</span>}
                      </td>
                      <td className="py-1 text-right tabular-nums">{t('points', { max: levelAreaPoints[area].max, points: value })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </Card>
        )
      })}
    </section>
  )
}
