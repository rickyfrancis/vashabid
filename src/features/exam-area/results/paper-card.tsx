'use client'

import { useFormatter, useTranslations } from 'next-intl'
import { useState, useTransition } from 'react'

import { Button, Card } from '@/components/ui'
import { isSessionEnded } from '@/lib/private-installation/session-ended'
import type { StoredPaper } from '../attempts-repository'
import type { Day } from '../days'
import { deletePaper } from './actions'
import { paperResult } from './paper'
import { PaperForm } from './paper-form'
import { LevelsTable } from './levels-table'
import { formValuesOf } from './paper-form-values'

/** One practice exam on paper: its levels, the overall result, what is missing, and the way to correct or delete it. */
export function PaperCard({ paper, today }: { paper: StoredPaper; today: Day }) {
  const t = useTranslations('ExamArea.results')
  const format = useFormatter()
  const [open, setOpen] = useState<'correct' | 'delete' | null>(null)
  const [failed, setFailed] = useState(false)
  const [deleting, startDeleting] = useTransition()
  const name = paper.name ?? t('unnamed')
  const titleId = `paper-${paper.id}`

  const remove = () =>
    startDeleting(async () => {
      setFailed(false)
      try {
        await deletePaper(paper.id)
      } catch (error) {
        // The page around this offers signing in again.
        if (isSessionEnded(error)) throw error
        setFailed(true)
      }
    })

  return (
    <Card aria-labelledby={titleId} className="space-y-4 p-4" role="article">
      <div>
        <h3 className="break-words text-lg font-semibold text-foreground" id={titleId}>{name}</h3>
        <p className="text-sm text-muted">{format.dateTime(new Date(`${paper.day}T00:00:00.000Z`), { dateStyle: 'long', timeZone: 'UTC' })}</p>
      </div>
      <LevelsTable id={titleId} result={paperResult(paper.points)} />

      {open === 'delete' ? (
        <div className="space-y-2">
          <p className="font-semibold text-foreground">{t('deleteQuestion')}</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={deleting} onClick={remove} variant="danger">{t('deleteYes')}</Button>
            <Button onClick={() => setOpen(null)} variant="secondary">{t('deleteNo')}</Button>
          </div>
          {failed ? <p className="text-sm font-medium text-error dark:text-accent-300" role="alert">{t('deleteFailed')}</p> : null}
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            aria-expanded={open === 'correct'}
            aria-label={t('correctLabel', { name })}
            onClick={() => setOpen(open === 'correct' ? null : 'correct')}
            size="sm"
            variant="secondary"
          >
            {t('correct')}
          </Button>
          <Button aria-label={t('deleteLabel', { name })} onClick={() => setOpen('delete')} size="sm" variant="ghost">{t('delete')}</Button>
        </div>
      )}
      {open === 'correct' ? <PaperForm id={paper.id} today={today} values={formValuesOf(paper)} /> : null}
    </Card>
  )
}
