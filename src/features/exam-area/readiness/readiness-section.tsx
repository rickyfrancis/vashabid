import { useFormatter, useTranslations } from 'next-intl'

import { Card } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import { GrammarTopicLink } from '@/features/grammar/topic-link'
import { germanSpeakingCriteria } from '../speaking/practice/grade'
import { germanCriteria } from '../writing/grade'
import type { FrequentMistakes } from './mistakes'
import { germanReadinessAreas } from './german-areas'
import { ENOUGH, type AreaReadiness, type ReadinessArea } from './readiness'

const inPercent = (area: ReadinessArea) => area === 'hoeren' || area === 'lesen'

/** How ready the learner is in each area (#161), and the mistakes that come back. Never one number for all areas. */
export function ReadinessSection({ areas, mistakes }: { areas: readonly AreaReadiness[]; mistakes: FrequentMistakes }) {
  const t = useTranslations('ExamArea.readiness')
  return (
    <>
      <section aria-labelledby="readiness-title" className="space-y-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-foreground" id="readiness-title">{t('title')}</h2>
          <p className="mt-1 leading-7 text-muted">{t('intro')}</p>
        </div>
        {areas.map((area) => <AreaCard key={area.area} readiness={area} />)}
      </section>
      <MistakesSection mistakes={mistakes} />
    </>
  )
}

/** How far to B1 (or to passing), or that it is reached. */
export function ReadinessGap({ area, gap }: { area: ReadinessArea; gap: number }) {
  const t = useTranslations('ExamArea.readiness')
  if (gap === 0) return t(area === 'lid' ? 'reachedLid' : 'reached')
  return t(area === 'lid' ? 'gapLid' : inPercent(area) ? 'gapPercent' : 'gap', { points: gap })
}

/** What an area needs before it can tell. */
export function ReadinessRule({ area }: { area: ReadinessArea }) {
  const t = useTranslations('ExamArea.readiness')
  const rule: { items: number } | { results: number } = ENOUGH[area]
  return t.rich(`rule.${area}`, { count: 'items' in rule ? rule.items : rule.results, de: (chunks) => <span lang="de">{chunks}</span> })
}

/** The lines of the official points in words. */
export function ReadinessLines({ area, lines }: Pick<AreaReadiness, 'area' | 'lines'>) {
  const t = useTranslations('ExamArea.readiness')
  if (area === 'lid') return t('linesLid', { max: lines.max, pass: lines.B1 })
  return t(inPercent(area) ? 'linesPercent' : 'lines', { a2: lines.A2 ?? 0, b1: lines.B1 })
}

function AreaCard({ readiness: { area, change, lines, now, results } }: { readiness: AreaReadiness }) {
  const t = useTranslations('ExamArea.readiness')
  const format = useFormatter()
  const shown = (points: number) => (inPercent(area) ? t('percent', { points }) : t('points', { max: lines.max, points }))
  return (
    // Its own name, so that it is not taken for the field of the same area in the form of a practice exam.
    <Card aria-label={t('areaLabel', { area: t(`areas.${area}`) })} className="space-y-3 p-4" role="region">
      <h3 className="text-lg font-semibold text-foreground">
        {t(`areas.${area}`)} <span className="text-sm font-normal text-muted" lang="de">{germanReadinessAreas[area]}</span>
      </h3>
      {now ? (
        <div className="space-y-1">
          <p className="font-semibold text-foreground">{t('level', { level: t(`levels.${now.level}`) })}</p>
          <p className="tabular-nums">{shown(now.points)}</p>
          <p><ReadinessGap area={area} gap={now.gap} /></p>
          {change === null ? null : <p className="text-sm text-muted">{t('change', { change })}</p>}
        </div>
      ) : (
        <div className="space-y-1">
          <p className="font-semibold text-foreground">{t('notEnough')}</p>
          <p className="text-sm text-muted"><ReadinessRule area={area} /></p>
        </div>
      )}
      {results.length > 0 ? <OverTime area={area} lines={lines} results={results} /> : null}
      <p className="text-sm text-muted">
        <ReadinessLines area={area} lines={lines} />
      </p>
      {results.length > 0 ? (
        <details>
          <summary className="cursor-pointer py-2 text-sm font-semibold text-brand-700 dark:text-brand-300">{t('table')}</summary>
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th scope="col">{t('day')}</th>
                <th scope="col">{t('kind')}</th>
                <th className="text-right" scope="col">{t('result')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {results.map(({ counts, day, kind, points }, index) => (
                <tr key={index}>
                  <td className="py-1">{format.dateTime(new Date(`${day}T00:00:00.000Z`), { dateStyle: 'medium', timeZone: 'UTC' })}</td>
                  <td className="py-1">
                    {t(`kinds.${kind}`)}
                    {counts ? null : <span className="ml-1 text-muted">({t('repeat')})</span>}
                  </td>
                  <td className="py-1 text-right tabular-nums">{shown(points)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      ) : null}
    </Card>
  )
}

const WIDTH = 320
const HEIGHT = 100
const PAD = 8

/** The results over time with the lines; for the eye only, the table says the same. A hollow dot is a repeat. */
function OverTime({ area, lines, results }: Pick<AreaReadiness, 'area' | 'lines' | 'results'>) {
  const x = (index: number) => PAD + (results.length === 1 ? (WIDTH - 2 * PAD) / 2 : (index * (WIDTH - 2 * PAD)) / (results.length - 1))
  const y = (value: number) => HEIGHT - PAD - (value / lines.max) * (HEIGHT - 2 * PAD)
  const drawn = [['A2', lines.A2], [area === 'lid' ? '' : 'B1', lines.B1]] as const
  return (
    <svg aria-hidden="true" className="h-auto w-full text-brand-700 dark:text-brand-300" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
      {drawn.map(([level, line]) =>
        line === null ? null : (
          <g key={`${level}-${line}`}>
            <line className="stroke-border-strong" strokeDasharray="4 4" x1={0} x2={WIDTH} y1={y(line)} y2={y(line)} />
            <text className="fill-muted text-[10px]" textAnchor="end" x={WIDTH - 2} y={y(line) - 3}>{level}</text>
          </g>
        ),
      )}
      {results.map(({ counts, points }, index) => (
        <circle cx={x(index)} cy={y(points)} fill={counts ? 'currentColor' : 'var(--color-surface, white)'} key={index} r={4} stroke="currentColor" strokeWidth={2} />
      ))}
    </svg>
  )
}

export function MistakesSection({ mistakes: { kinds, topics } }: { mistakes: FrequentMistakes }) {
  const t = useTranslations('ExamArea.readiness')
  return (
    <section aria-labelledby="mistakes-title" className="space-y-3">
      <div>
        <h2 className="font-display text-2xl font-semibold text-foreground" id="mistakes-title">{t('mistakesTitle')}</h2>
        <p className="mt-1 leading-7 text-muted">{t('mistakesIntro')}</p>
      </div>
      <Card className="p-4">
        {topics.length === 0 && kinds.length === 0 ? (
          <p className="text-muted">{t('mistakesNone')}</p>
        ) : (
          <ul className="divide-y divide-border">
            {topics.map(({ cards, sources, times, topic }) => (
              <li className="space-y-1 py-2" key={topic.slug}>
                <GrammarTopicLink topic={topic} />
                <p className="text-sm text-muted">{t('topicTimes', { sources: t(`sources.${sources.length > 1 ? 'both' : sources[0]}`), times })}</p>
                {cards > 0 ? (
                  <Link className="text-sm font-semibold text-brand-700 underline underline-offset-4 dark:text-brand-300" href="/review">
                    {t('cards', { count: cards })}
                  </Link>
                ) : null}
              </li>
            ))}
            {kinds.map(({ area, criterion, times }) => (
              <li className="py-2" key={`${area}-${criterion}`}>
                <span className="font-semibold text-foreground" lang="de">
                  {area === 'schreiben' ? germanCriteria[criterion as keyof typeof germanCriteria] : germanSpeakingCriteria[criterion as keyof typeof germanSpeakingCriteria]}
                </span>{' '}
                <span className="text-sm text-muted">
                  {t('kindTimes', { times })} <span lang="de">{germanReadinessAreas[area]}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  )
}
