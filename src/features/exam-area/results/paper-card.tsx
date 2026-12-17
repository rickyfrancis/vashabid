'use client'

import { useFormatter, useTranslations } from 'next-intl'
import { useState, useTransition } from 'react'

import { Badge, Button, Card } from '@/components/ui'
import { levelAreas } from '@/features/exam/parts'
import { isSessionEnded } from '@/lib/private-installation/session-ended'
import type { StoredPaper } from '../attempts-repository'
import type { Day } from '../days'
import { deletePaper } from './actions'
import { paperResult } from './paper'
import { PaperForm } from './paper-form'
import { formValuesOf, germanAreaNames } from './paper-form-values'

/** One practice exam on paper: its levels, the overall result, what is missing, and the way to correct or delete it. */
export function PaperCard({ paper, today }: { paper: StoredPaper; today: Day }) {
  const t = useTranslations('ExamArea.results')
  const format = useFormatter()
  const [open, setOpen] = useState<'correct' | 'delete' | null>(null)
  const [failed, setFailed] = useState(false)
  const [deleting, startDeleting] = useTransition()
  const { areas, missingForB1, overall } = paperResult(paper.points)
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
      <p className="text-xl font-semibold text-foreground">{overall ? t('overall', { level: t(`levels.${overall}`) }) : t('noOverall')}</p>

      <table className="w-full text-left">
        <tbody className="divide-y divide-border">
          {levelAreas.map((area) => {
            const result = areas[area]
            return (
              <tr className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2" key={area}>
                <th className="w-full font-semibold text-foreground" scope="row">
                  {t(`areas.${area}`)}
                  <span className="ml-2 text-sm font-normal text-muted" lang="de">{germanAreaNames[area]}</span>
                </th>
                {result ? (
                  <>
                    <td className="tabular-nums">{t('points', { max: result.max, points: result.points })}</td>
                    <td><Badge tone={result.level === 'B1' ? 'success' : 'neutral'}>{t(`levels.${result.level}`)}</Badge></td>
                    <td className="text-sm text-muted">
                      {result.missing ? t('toNext', { level: t(`levels.${result.missing.level}`), points: result.missing.points }) : null}
                    </td>
                  </>
                ) : (
                  <td className="text-muted">{t('notDone')}</td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>

      {missingForB1 && missingForB1.length > 0 ? (
        <div>
          <p className="font-semibold text-foreground" id={`${titleId}-way`}>{t('missingTitle')}</p>
          <ul aria-labelledby={`${titleId}-way`} className="list-disc pl-5">
            {missingForB1.map(({ area, level, points }) => (
              <li key={area}>{t('missing', { area: t(`areas.${area}`), level: t(`levels.${level}`), points })}</li>
            ))}
          </ul>
        </div>
      ) : null}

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
