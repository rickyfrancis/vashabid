import { useFormatter, useTranslations } from 'next-intl'

import { Card } from '@/components/ui'
import type { StoredPaper } from '../attempts-repository'
import type { Day } from '../days'
import { ExamPageFrame } from '../exam-page-frame'
import type { ItemTaskOverview } from '../item-tasks/service'
import { listeningParts } from '../listening/types'
import { readingParts } from '../reading/types'
import type { MockListed } from '../mock/types'
import { gradedParts } from '../speaking/practice/steps'
import type { SpeakingResults } from '../speaking/practice/progress'
import { examParts, examTopics, type ExamPart } from '@/features/exam/parts'
import { levelAreaPoints } from '@/features/exam/scoring'
import type { ListedWritingTask } from '../writing/types'
import { ReadinessSection } from '../readiness/readiness-section'
import type { ReadinessView } from '../readiness/service'
import { SheetResultsSection, type PracticeTasks } from '../sheets/ui/sheet-results'
import type { SheetResults } from '../sheets/types'
import { MockCard } from './mock-card'
import { PaperCard } from './paper-card'
import { PaperForm } from './paper-form'
import { emptyFormValues } from './paper-form-values'
import { PointsOverTime } from './points-over-time'

export function ResultsPageContent({ letters = [], listening, mocks = [], papers, readiness, reading, sheets, speaking, today }: {
  /** The tasks of Schreiben with the points of their latest letter (#157). */
  letters?: ListedWritingTask[]
  listening: ItemTaskOverview['firstTry']
  /** The closed mock exams (#151), the newest first. */
  mocks?: MockListed[]
  papers: StoredPaper[]
  /** Readiness per area and the mistakes that come back (#161). */
  readiness?: ReadinessView
  reading: ItemTaskOverview['firstTry']
  /** The finished answer sheets (#259), with the practice tasks their weakest Teil leads to. */
  sheets?: { results: SheetResults; tasks: PracticeTasks }
  speaking: SpeakingResults
  today: Day
}) {
  const t = useTranslations('ExamArea.results')
  // Papers and mocks by their day, the newest first; papers come newest first already.
  const listed = [...papers.map((paper) => ({ day: paper.day, kind: 'paper' as const, paper })), ...mocks.map((mock) => ({ day: mock.day, kind: 'mock' as const, mock }))]
    .map((each, order) => ({ ...each, order }))
    .sort((a, b) => b.day.localeCompare(a.day) || a.order - b.order)
  return (
    <ExamPageFrame intro={t('intro')} title={t('title')}>
      {readiness ? <ReadinessSection areas={readiness.areas} mistakes={readiness.mistakes} /> : null}
      <Card className="p-4">
        <details open={papers.length === 0}>
          <summary className="cursor-pointer py-2 text-lg font-semibold text-foreground">{t('addTitle')}</summary>
          <div className="mt-2">
            <PaperForm id={null} today={today} values={emptyFormValues(today)} />
          </div>
        </details>
      </Card>
      <section aria-labelledby="papers-title" className="space-y-4">
        <h2 className="font-display text-2xl font-semibold text-foreground" id="papers-title">{t('listTitle')}</h2>
        {listed.length > 0
          ? listed.map((each) => (each.kind === 'mock' ? <MockCard key={`mock-${each.mock.id}`} mock={each.mock} /> : <PaperCard key={each.paper.id} paper={each.paper} today={today} />))
          : <p>{t('none')}</p>}
        <p className="text-sm text-muted">{t('unofficial')}</p>
      </section>
      <PointsOverTime mocks={mocks} papers={papers} />
      {sheets ? <SheetResultsSection {...sheets} /> : null}
      <FirstTry parts={readingParts} results={reading} title="firstTryTitle" />
      <FirstTry parts={listeningParts} results={listening} title="listeningFirstTryTitle" />
      <WritingResults letters={letters} />
      <SpeakingProgress speaking={speaking} />
    </ExamPageFrame>
  )
}

/** The latest points of each letter task (#157): a person's where they exist, else the AI's, a practice estimate. */
export function WritingResults({ letters }: { letters: ListedWritingTask[] }) {
  const t = useTranslations('ExamArea.results')
  const graded = letters.filter((letter) => letter.points !== null)
  return (
    <section aria-labelledby="writing-title" className="space-y-3">
      <div>
        <h2 className="font-display text-2xl font-semibold text-foreground" id="writing-title">
          {t('writingTitle')} (<span lang="de">Schreiben</span>)
        </h2>
        <p className="mt-1 leading-7 text-muted">{t('writingIntro')}</p>
      </div>
      <Card className="p-4">
        {graded.length === 0 ? (
          <p className="text-muted">{t('writingNone')}</p>
        ) : (
          <table className="w-full text-left">
            <tbody className="divide-y divide-border">
              {graded.map(({ id, points, pointsBy, topic }) => (
                <tr key={id}>
                  <th className="py-2 pr-2 font-normal" lang="de" scope="row">{examTopics[topic]}</th>
                  <td className="py-2 text-right tabular-nums">{t('points', { max: levelAreaPoints.schreiben.max, points: points! })}</td>
                  <td className="py-2 pl-3 text-right text-sm text-muted">{t(pointsBy === 'person' ? 'writingByPerson' : 'writingByAi')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </section>
  )
}

/** Speaking alone (#149): per part the latest points per criterion and the speed over time, once there are enough answers. */
export function SpeakingProgress({ speaking }: { speaking: SpeakingResults }) {
  const t = useTranslations('ExamArea.results')
  const criteria = useTranslations('ExamSpeakingPractice.grade.criteria')
  const format = useFormatter()
  const dayOf = (day: string) => format.dateTime(new Date(day), { dateStyle: 'medium' })
  return (
    <section aria-labelledby="speaking-title" className="space-y-3">
      <div>
        <h2 className="font-display text-2xl font-semibold text-foreground" id="speaking-title">{t('speakingTitle')}</h2>
        <p className="mt-1 leading-7 text-muted">{t('speakingIntro')}</p>
      </div>
      {gradedParts.map((part) => {
        const { isEnough, latest, speed } = speaking[part]
        const titleId = `speaking-${part}`
        return (
          <Card aria-labelledby={titleId} className="space-y-3 p-4" key={part} role="region">
            <h3 className="text-lg font-semibold text-foreground" id={titleId} lang="de">{examParts[part].label}</h3>
            {!isEnough ? (
              <p className="text-muted">{t('notEnough')}</p>
            ) : (
              <>
                {latest ? (
                  <table className="w-full text-left">
                    <caption className="text-left text-sm text-muted">{t('speakingLatest', { day: dayOf(latest.day) })}</caption>
                    <tbody className="divide-y divide-border">
                      {latest.criteria.map(({ criterion, max, points }) => (
                        <tr key={criterion}>
                          <th className="py-2 font-normal" scope="row">{criteria(criterion)}</th>
                          <td className="py-2 text-right tabular-nums">{t('speakingPoints', { max, points })}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : null}
                {/* Nothing of a conversation with the AI partner is timed. */}
                {part === 'sprechen-3' ? null : <div>
                  <p className="text-sm text-muted">{t('speakingSpeed')}</p>
                  <ul className="mt-1 space-y-1 tabular-nums">
                    {speed.map(({ day, wordsPerMinute }) => <li key={day}>{t('speakingSpeedOn', { count: wordsPerMinute, day: dayOf(day) })}</li>)}
                  </ul>
                </div>}
              </>
            )}
          </Card>
        )
      })}
    </section>
  )
}

/** Reading (#139) or listening (#146): how much of each part was right in tasks never seen before. */
export function FirstTry({ parts, results, title }: { parts: readonly ExamPart[]; results: ItemTaskOverview['firstTry']; title: 'firstTryTitle' | 'listeningFirstTryTitle' }) {
  const t = useTranslations('ExamArea.results')
  const titleId = `${title}-title`
  return (
    <section aria-labelledby={titleId} className="space-y-3">
      <div>
        <h2 className="font-display text-2xl font-semibold text-foreground" id={titleId}>{t(title)}</h2>
        <p className="mt-1 leading-7 text-muted">{t('firstTryIntro')}</p>
      </div>
      <Card className="px-4">
        <table aria-labelledby={titleId} className="w-full text-left">
          <tbody className="divide-y divide-border">
            {parts.map((part) => {
              const result = results[part]
              return (
                <tr key={part}>
                  <th className="py-3 font-semibold text-foreground" lang="de" scope="row">{examParts[part].label}</th>
                  <td className={result?.isEnough ? 'py-3 text-right tabular-nums' : 'py-3 text-right text-muted'}>
                    {result?.isEnough ? t('firstTry', { right: result.right, total: result.total }) : t('notEnough')}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Card>
    </section>
  )
}
