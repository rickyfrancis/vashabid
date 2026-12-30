import { useTranslations } from 'next-intl'
import { useId } from 'react'

import { buttonStyles, Card } from '@/components/ui'
import { examPath } from '@/features/exams/paths'
import { partsSummary } from '../parts-summary'
import type { OpenSheet } from '../types'
import { SheetLink } from './sheet-link'

/** The open answer sheet on the page Today of the old design (#259). The new one has it on its Continue card. */
export function OpenSheetCard({ sheet: { handedIn, id, letter, parts, test } }: { sheet: OpenSheet }) {
  const t = useTranslations('ExamSheets.open')
  const titleId = useId()
  return (
    <Card aria-labelledby={titleId} className="flex flex-wrap items-center justify-between gap-3 p-4" role="region">
      <div className="min-w-0">
        <h2 className="text-lg font-semibold text-foreground" id={titleId}>{t('unfinished')}</h2>
        <p className="[overflow-wrap:anywhere]">{test.name}</p>
        <p className="text-sm text-muted" lang="de">{partsSummary(parts, letter)}</p>
      </div>
      <SheetLink aria-label={t(handedIn ? 'checkName' : 'goOnName', { name: test.name })} className={buttonStyles({ size: 'lg' })} href={examPath('dtz-b1', 'practise', 'sheets', id)}>
        {t(handedIn ? 'check' : 'goOn')}
      </SheetLink>
    </Card>
  )
}
