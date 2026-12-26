'use client'

import { useFormatter, useTranslations } from 'next-intl'

import { SITE_TIME_ZONE } from '@/features/exam-area/days'
import type { NextReview, ReviewStatusView } from './vocabulary-service'

/**
 * Where a word of the learner's vocabulary stands in review (#226), beside the vocabulary status: waiting to be learnt,
 * or its learning stage and when it comes up next. Null shows nothing.
 */
export function WordReviewStatus({ status }: { status: null | ReviewStatusView }) {
  const t = useTranslations('WordReviewStatus')
  const format = useFormatter()
  if (!status) return null

  const when = (next: NextReview) =>
    next.when === 'date'
      ? t('nextDate', { date: format.dateTime(new Date(next.at), { dateStyle: 'medium', timeZone: SITE_TIME_ZONE }) })
      : t(next.when)

  return (
    <div aria-label={t('label')} className="mt-3 space-y-1 text-sm leading-6 text-muted" role="group">
      {status.kind === 'waiting' ? (
        <p>{t('waiting')}</p>
      ) : (
        <>
          <p>{t(status.stage)}</p>
          {status.next ? <p>{when(status.next)}</p> : null}
        </>
      )}
    </div>
  )
}
