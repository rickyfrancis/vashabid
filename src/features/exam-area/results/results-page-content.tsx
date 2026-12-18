import { useTranslations } from 'next-intl'

import { Card } from '@/components/ui'
import { examParts, type ExamPart } from '@/features/exam/parts'
import type { StoredPaper } from '../attempts-repository'
import type { Day } from '../days'
import { ExamPageFrame } from '../exam-page-frame'
import type { ItemTaskOverview } from '../item-tasks/service'
import { listeningParts } from '../listening/types'
import { readingParts } from '../reading/types'
import type { MockListed } from '../mock/types'
import { MockCard } from './mock-card'
import { PaperCard } from './paper-card'
import { PaperForm } from './paper-form'
import { emptyFormValues } from './paper-form-values'
import { PointsOverTime } from './points-over-time'

export function ResultsPageContent({ listening, mocks = [], papers, reading, today }: {
  listening: ItemTaskOverview['firstTry']
  /** The closed mock exams (#151), the newest first. */
  mocks?: MockListed[]
  papers: StoredPaper[]
  reading: ItemTaskOverview['firstTry']
  today: Day
}) {
  const t = useTranslations('ExamArea.results')
  // Papers and mocks by their day, the newest first; papers come newest first already.
  const listed = [...papers.map((paper) => ({ day: paper.day, kind: 'paper' as const, paper })), ...mocks.map((mock) => ({ day: mock.day, kind: 'mock' as const, mock }))]
    .map((each, order) => ({ ...each, order }))
    .sort((a, b) => b.day.localeCompare(a.day) || a.order - b.order)
  return (
    <ExamPageFrame intro={t('intro')} title={t('title')}>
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
      <FirstTry parts={readingParts} results={reading} title="firstTryTitle" />
      <FirstTry parts={listeningParts} results={listening} title="listeningFirstTryTitle" />
    </ExamPageFrame>
  )
}

/** Reading (#139) or listening (#146): how much of each part was right in tasks never seen before. */
function FirstTry({ parts, results, title }: { parts: readonly ExamPart[]; results: ItemTaskOverview['firstTry']; title: 'firstTryTitle' | 'listeningFirstTryTitle' }) {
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
