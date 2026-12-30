import { useTranslations } from 'next-intl'
import { useId } from 'react'

import { buttonStyles, Card } from '@/components/ui'
import { examPath } from '@/features/exams/paths'
import { partsSummary } from '../parts-summary'
import type { OpenSheet } from '../types'
import { SheetLink } from './sheet-link'

/** The way from Practise to the answer sheet (#256), with the open sheets to go on with. */
export function AnswerSheetCard({ open }: { open: OpenSheet[] }) {
  const t = useTranslations('ExamSheets')
  const titleId = useId()
  return (
    <Card aria-labelledby={titleId} className="space-y-3 p-4" role="region">
      <div>
        <h2 className="font-display text-2xl font-semibold text-foreground" id={titleId}>{t('title')}</h2>
        <p className="mt-1 leading-7 text-muted">{t('cardText')}</p>
      </div>
      {open.length > 0 ? (
        <ul className="divide-y divide-border">
          {open.map(({ handedIn, id, letter, parts, test }) => (
            <li className="flex min-h-14 items-center justify-between gap-3 py-2" key={id}>
              <span className="min-w-0">
                <span className="block font-semibold text-foreground [overflow-wrap:anywhere]">{test.name}</span>
                <span className="block text-sm text-muted" lang="de">{partsSummary(parts, letter)}</span>
              </span>
              <SheetLink aria-label={t(handedIn ? 'open.checkName' : 'open.goOnName', { name: test.name })} className={buttonStyles({ className: 'shrink-0', size: 'lg' })} href={examPath('dtz-b1', 'practise', 'sheets', id)}>
                {t(handedIn ? 'open.check' : 'open.goOn')}
              </SheetLink>
            </li>
          ))}
        </ul>
      ) : null}
      <SheetLink className={buttonStyles({ className: 'w-full', size: 'lg', variant: 'secondary' })} href={examPath('dtz-b1', 'practise', 'sheets')}>
        {t('cardLink')}
      </SheetLink>
    </Card>
  )
}
