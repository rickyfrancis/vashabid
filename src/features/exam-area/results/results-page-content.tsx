import { useTranslations } from 'next-intl'

import { Card } from '@/components/ui'
import { examParts } from '@/features/exam/parts'
import type { StoredPaper } from '../attempts-repository'
import type { Day } from '../days'
import { ExamPageFrame } from '../exam-page-frame'
import type { ItemTaskOverview } from '../item-tasks/service'
import { readingParts } from '../reading/types'
import { PaperCard } from './paper-card'
import { PaperForm } from './paper-form'
import { emptyFormValues } from './paper-form-values'

export function ResultsPageContent({ papers, reading, today }: { papers: StoredPaper[]; reading: ItemTaskOverview['firstTry']; today: Day }) {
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
      <section aria-labelledby="first-try-title" className="space-y-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-foreground" id="first-try-title">{t('firstTryTitle')}</h2>
          <p className="mt-1 leading-7 text-muted">{t('firstTryIntro')}</p>
        </div>
        <Card className="px-4">
          <table aria-labelledby="first-try-title" className="w-full text-left">
            <tbody className="divide-y divide-border">
              {readingParts.map((part) => {
                const result = reading[part]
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
    </ExamPageFrame>
  )
}
