import { useTranslations } from 'next-intl'

import { Card } from '@/components/ui'
import type { StoredPaper } from '../attempts-repository'
import type { Day } from '../days'
import { ExamPageFrame } from '../exam-page-frame'
import { PaperCard } from './paper-card'
import { PaperForm } from './paper-form'
import { emptyFormValues } from './paper-form-values'

export function ResultsPageContent({ papers, today }: { papers: StoredPaper[]; today: Day }) {
  const t = useTranslations('ExamArea.results')
  return (
    <ExamPageFrame intro={t('intro')} title={t('title')}>
      <Card className="p-4">
        <details open={papers.length === 0}>
          <summary className="flex min-h-11 cursor-pointer items-center text-lg font-semibold text-foreground">{t('addTitle')}</summary>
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
    </ExamPageFrame>
  )
}
