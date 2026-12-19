import { useFormatter, useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { Badge, Card } from '@/components/ds'
import { AppFrame } from '@/components/frame/app-frame'
import { examParts, examTopics, type ExamPart } from '@/features/exam/parts'
import { levelAreaPoints } from '@/features/exam/scoring'
import { Link } from '@/features/i18n/navigation'
import type { StoredPaper } from '../attempts-repository'
import type { Day } from '../days'
import type { ItemTaskOverview } from '../item-tasks/service'
import { listeningParts } from '../listening/types'
import type { MockListed } from '../mock/types'
import { germanReadinessAreas } from '../readiness/german-areas'
import type { FrequentMistakes } from '../readiness/mistakes'
import type { AreaReadiness } from '../readiness/readiness'
import { MistakesSection } from '../readiness/readiness-section'
import { SpeakingProgress } from '../results/results-page-content'
import type { SpeakingResults } from '../speaking/practice/progress'
import { readingParts } from '../reading/types'
import { PaperCard } from '../results/paper-card'
import { PaperForm } from '../results/paper-form'
import { emptyFormValues } from '../results/paper-form-values'
import type { ListedWritingTask } from '../writing/types'
import { areaClass, AreaTile } from './areas'
import type { WeekDay } from './week'
import { WeekChart } from './week-chart'

/**
 * Progress in the new design (#174): readiness over time per area, the minutes of the week and the results of mock
 * exams and practice exams on paper. The numbers are those of the Results page.
 */
export function ProgressScreen({ areas, letters = [], listening, mistakes, mocks = [], papers, reading, settings, speaking, today, week }: {
  areas: readonly AreaReadiness[]
  letters?: ListedWritingTask[]
  listening: ItemTaskOverview['firstTry']
  mistakes: FrequentMistakes
  mocks?: MockListed[]
  papers: StoredPaper[]
  reading: ItemTaskOverview['firstTry']
  settings?: ReactNode
  speaking: SpeakingResults
  today: Day
  week: readonly WeekDay[]
}) {
  const t = useTranslations('ExamHome.progress')
  const r = useTranslations('ExamArea.results')
  const graded = letters.filter((letter) => letter.points !== null)
  const listed = [...papers.map((paper) => ({ day: paper.day, kind: 'paper' as const, paper })), ...mocks.map((mock) => ({ day: mock.day, kind: 'mock' as const, mock }))]
    .map((each, order) => ({ ...each, order }))
    .sort((a, b) => b.day.localeCompare(a.day) || a.order - b.order)
  return (
    <AppFrame actions={settings} title={t('title')}>
      <section aria-labelledby="ed-trends-title" className="ed-stack">
        <h2 className="ds-t-section" id="ed-trends-title">{t('readinessTitle')}</h2>
        {areas.map((area) => <Trend key={area.area} readiness={area} />)}
      </section>

      <MistakesSection mistakes={mistakes} />

      <Card><WeekChart week={week} /></Card>

      <section aria-labelledby="ed-mocks-title" className="ed-stack">
        <h2 className="ds-t-section" id="ed-mocks-title">{t('mocksTitle')}</h2>
        {listed.length === 0 ? <p>{t('noMocks')}</p> : null}
        {listed.map((each) => (each.kind === 'mock' ? <MockRow key={`mock-${each.mock.id}`} mock={each.mock} /> : <PaperCard key={each.paper.id} paper={each.paper} today={today} />))}
        <Card>
          <details open={papers.length === 0 && mocks.length === 0}>
            <summary className="ds-t-title2">{t('addPaper')}</summary>
            <PaperForm id={null} today={today} values={emptyFormValues(today)} />
          </details>
        </Card>
        <p className="ds-t-meta">{r('unofficial')}</p>
      </section>

      <FirstTry parts={readingParts} results={reading} title={r('firstTryTitle')} />
      <FirstTry parts={listeningParts} results={listening} title={r('listeningFirstTryTitle')} />

      {graded.length > 0 ? (
        <section aria-labelledby="ed-letters-title" className="ed-stack">
          <h2 className="ds-t-section" id="ed-letters-title">{t('lettersTitle')}</h2>
          <Card>
            <table className="ed-table">
              <tbody>
                {graded.map(({ id, points, pointsBy, topic }) => (
                  <tr key={id}>
                    <th lang="de" scope="row">{examTopics[topic]}</th>
                    <td>{r('points', { max: levelAreaPoints.schreiben.max, points: points! })}<br /><span className="ds-t-meta">{r(pointsBy === 'person' ? 'writingByPerson' : 'writingByAi')}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </section>
      ) : null}
      <SpeakingProgress speaking={speaking} />
    </AppFrame>
  )
}

const WIDTH = 320
const HEIGHT = 100
const PAD = 8
const inPercent = (area: AreaReadiness['area']) => area === 'hoeren' || area === 'lesen'

/** One area over time: the level now, the results with the lines of the exam; the table says the same in words. */
function Trend({ readiness: { area, change, lines, now, results } }: { readiness: AreaReadiness }) {
  const t = useTranslations('ExamArea.readiness')
  const h = useTranslations('ExamHome.progress')
  const format = useFormatter()
  const name = t(`areas.${area}`)
  const shown = (points: number) => (inPercent(area) ? t('percent', { points }) : t('points', { max: lines.max, points }))
  const x = (index: number) => PAD + (results.length === 1 ? (WIDTH - 2 * PAD) / 2 : (index * (WIDTH - 2 * PAD)) / (results.length - 1))
  const y = (value: number) => HEIGHT - PAD - (value / lines.max) * (HEIGHT - 2 * PAD)
  return (
    <Card aria-label={t('areaLabel', { area: name })} className={`ed-stack ${areaClass(area)}`} role="region">
      <div className="ed-continue-head">
        <AreaTile area={area} />
        <div>
          <h3 className="ds-t-title2" lang="de">{germanReadinessAreas[area]}</h3>
          <p className="ds-t-meta">
            {now ? <>{t('level', { level: t(`levels.${now.level}`) })} · {shown(now.points)}{change === null ? '' : ` · ${t('change', { change })}`}</> : t('notEnough')}
          </p>
        </div>
      </div>
      {results.length > 0 ? (
        <>
          <svg aria-label={h('trendLabel', { area: name })} className="ed-trend" role="img" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
            {([['A2', lines.A2], [area === 'lid' ? '' : 'B1', lines.B1]] as const).map(([level, line]) =>
              line === null ? null : (
                <g key={`${level}-${line}`}>
                  <line strokeDasharray="4 4" x1={0} x2={WIDTH} y1={y(line)} y2={y(line)} />
                  <text textAnchor="end" x={WIDTH - 2} y={y(line) - 3}>{level}</text>
                </g>
              ),
            )}
            {results.map(({ counts, points }, index) => (
              <circle cx={x(index)} cy={y(points)} fill={counts ? 'currentColor' : 'var(--color-raised)'} key={index} r={4} stroke="currentColor" strokeWidth={2} />
            ))}
          </svg>
          <details>
            <summary className="ed-quiet-link">{t('table')}</summary>
            <table className="ed-table">
              <thead>
                <tr><th scope="col">{t('day')}</th><th scope="col">{t('kind')}</th><th scope="col">{t('result')}</th></tr>
              </thead>
              <tbody>
                {results.map(({ counts, day, kind, points }, index) => (
                  <tr key={index}>
                    <td>{format.dateTime(new Date(`${day}T00:00:00.000Z`), { dateStyle: 'medium', timeZone: 'UTC' })}</td>
                    <td>{t(`kinds.${kind}`)}{counts ? null : <span className="ds-t-meta"> ({t('repeat')})</span>}</td>
                    <td>{shown(points)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      ) : null}
    </Card>
  )
}

function MockRow({ mock }: { mock: MockListed }) {
  const t = useTranslations('ExamArea.results')
  const format = useFormatter()
  return (
    <Card aria-label={mock.form.title} className="ed-stack" role="article">
      <div className="ed-section-head">
        <h3 className="ds-t-title2" lang="de">{mock.form.title}</h3>
        <Badge>{t('mock')}</Badge>
      </div>
      <p className="ds-t-meta">{format.dateTime(new Date(`${mock.day}T00:00:00.000Z`), { dateStyle: 'long', timeZone: 'UTC' })}{mock.attemptNumber > 1 ? ` · ${t('repetition')}` : ''}</p>
      <p>
        {mock.isWhole && mock.result
          ? mock.result.overall ? t('overall', { level: t(`levels.${mock.result.overall}`) }) : t('noOverall')
          : t('hoerenLesenOnly', { max: mock.points.hoerenLesenMax, points: mock.points['hoeren-lesen'] ?? 0 })}
      </p>
      <Link className="ed-quiet-link" href={`/exam/mock/${mock.id}`}>{t('mockResult', { name: mock.form.title })}</Link>
    </Card>
  )
}

function FirstTry({ parts, results, title }: { parts: readonly ExamPart[]; results: ItemTaskOverview['firstTry']; title: string }) {
  const t = useTranslations('ExamArea.results')
  return (
    <section aria-label={title} className="ed-stack" role="region">
      <h2 className="ds-t-section">{title}</h2>
      <Card>
        <table className="ed-table">
          <tbody>
            {parts.map((part) => {
              const result = results[part]
              return (
                <tr key={part}>
                  <th lang="de" scope="row">{examParts[part].label}</th>
                  <td>{result?.isEnough ? t('firstTry', { right: result.right, total: result.total }) : t('notEnough')}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Card>
    </section>
  )
}
