import { ChevronRight } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { Card } from '@/components/ds'
import { AppFrame } from '@/components/frame/app-frame'
import type { StoredPaper } from '../attempts-repository'
import type { Day } from '../days'
import type { ItemTaskOverview } from '../item-tasks/service'
import { listeningParts } from '../listening/types'
import type { MockListed } from '../mock/types'
import { germanReadinessAreas } from '../readiness/german-areas'
import type { FrequentMistakes } from '../readiness/mistakes'
import type { AreaReadiness } from '../readiness/readiness'
import { MistakesSection, ReadinessGap, ReadinessLines, ReadinessRule } from '../readiness/readiness-section'
import { FirstTry, SpeakingProgress, WritingResults } from '../results/results-page-content'
import { SheetResultsSection, type PracticeTasks } from '../sheets/ui/sheet-results'
import type { SheetResults } from '../sheets/types'
import type { SpeakingResults } from '../speaking/practice/progress'
import { readingParts } from '../reading/types'
import { MockCard } from '../results/mock-card'
import { PaperCard } from '../results/paper-card'
import { PaperForm } from '../results/paper-form'
import { emptyFormValues } from '../results/paper-form-values'
import { PointsOverTime } from '../results/points-over-time'
import type { ListedWritingTask } from '../writing/types'
import { areaClass, AreaTile } from './areas'
import type { WeekDay } from './week'
import { WeekChart } from './week-chart'

/**
 * Progress in the new design (#174): readiness over time per area, the minutes of the week and the results of mock
 * exams and practice exams on paper. The numbers are those of the Results page.
 */
export function ProgressScreen({ areas, letters = [], listening, mistakes, mocks = [], papers, reading, settings, sheets, speaking, today, week }: {
  areas: readonly AreaReadiness[]
  letters?: ListedWritingTask[]
  listening: ItemTaskOverview['firstTry']
  mistakes: FrequentMistakes
  mocks?: MockListed[]
  papers: StoredPaper[]
  reading: ItemTaskOverview['firstTry']
  settings?: ReactNode
  sheets?: { results: SheetResults; tasks: PracticeTasks }
  speaking: SpeakingResults
  today: Day
  week: readonly WeekDay[]
}) {
  const t = useTranslations('ExamHome.progress')
  const r = useTranslations('ExamArea.results')
  const a = useTranslations('ExamArea.readiness')
  const listed = [...papers.map((paper) => ({ day: paper.day, kind: 'paper' as const, paper })), ...mocks.map((mock) => ({ day: mock.day, kind: 'mock' as const, mock }))]
    .map((each, order) => ({ ...each, order }))
    .sort((a, b) => b.day.localeCompare(a.day) || a.order - b.order)
  return (
    <div className="ed-old-tokens">
      <AppFrame actions={settings} title={t('title')}>
        <section aria-labelledby="ed-trends-title" className="ed-stack">
          <h2 className="ds-t-section" id="ed-trends-title">{t('readinessTitle')}</h2>
          <p className="ds-t-meta">{a('intro')}</p>
          {areas.map((area) => <Trend key={area.area} readiness={area} />)}
        </section>
  
        <MistakesSection mistakes={mistakes} />
  
        <Card><WeekChart week={week} /></Card>
  
        <section aria-labelledby="ed-mocks-title" className="ed-stack">
          <h2 className="ds-t-section" id="ed-mocks-title">{t('mocksTitle')}</h2>
          <p className="ds-t-meta">{r('intro')}</p>
          {listed.length === 0 ? <p>{t('noMocks')}</p> : null}
          {listed.map((each) => (each.kind === 'mock' ? <MockCard key={`mock-${each.mock.id}`} mock={each.mock} /> : <PaperCard key={each.paper.id} paper={each.paper} today={today} />))}
          <Card>
            <details open={papers.length === 0 && mocks.length === 0}>
              <summary className="ds-t-title2">{t('addPaper')}</summary>
              <PaperForm id={null} today={today} values={emptyFormValues(today)} />
            </details>
          </Card>
          <p className="ds-t-meta">{r('unofficial')}</p>
        </section>
  
        <PointsOverTime mocks={mocks} papers={papers} />
        {sheets ? <SheetResultsSection {...sheets} /> : null}
        <FirstTry parts={readingParts} results={reading} title="firstTryTitle" />
        <FirstTry parts={listeningParts} results={listening} title="listeningFirstTryTitle" />
        <WritingResults letters={letters} />
        <SpeakingProgress speaking={speaking} />
      </AppFrame>
    </div>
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
      <p>{now ? <ReadinessGap area={area} gap={now.gap} /> : <ReadinessRule area={area} />}</p>
      <p className="ds-t-meta"><ReadinessLines area={area} lines={lines} /></p>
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
            <summary className="ed-quiet-link"><ChevronRight aria-hidden="true" className="ds-icon ed-disclosure" />{t('table')}</summary>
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
