import { useTranslations } from 'next-intl'

import { Card } from '@/components/ui'
import { examParts, type ExamPart } from '@/features/exam/parts'
import type { StoredPaper } from '../attempts-repository'
import type { Day } from '../days'
import { ExamPageFrame } from '../exam-page-frame'
import type { ItemTaskOverview } from '../item-tasks/service'
import { listeningParts } from '../listening/types'
import { readingParts } from '../reading/types'
import { PaperCard } from './paper-card'
import { PaperForm } from './paper-form'
import { emptyFormValues } from './paper-form-values'

export function ResultsPageContent({ listening, papers, reading, today }: {
  listening: ItemTaskOverview['firstTry']
  papers: StoredPaper[]
  reading: ItemTaskOverview['firstTry']
  today: Day
}) {
  const t = useTranslations('ExamArea.results')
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
        {papers.length > 0 ? papers.map((paper) => <PaperCard key={paper.id} paper={paper} today={today} />) : <p>{t('none')}</p>}
        <p className="text-sm text-muted">{t('unofficial')}</p>
      </section>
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
