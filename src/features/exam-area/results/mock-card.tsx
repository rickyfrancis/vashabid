import { useFormatter, useTranslations } from 'next-intl'

import { Badge, Card } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import type { MockListed } from '../mock/types'
import { LevelsTable } from './levels-table'
import { examPath } from '@/features/exams/paths'

/** A mock exam among the results (#151): its levels as in the official form, and the way to its result and review. */
export function MockCard({ mock }: { mock: MockListed }) {
  const t = useTranslations('ExamArea.results')
  const format = useFormatter()
  const titleId = `mock-${mock.id}`
  return (
    <Card aria-labelledby={titleId} className="space-y-4 p-4" role="article">
      <div className="space-y-1">
        <h3 className="break-words text-lg font-semibold text-foreground" id={titleId} lang="de">{mock.form.title}</h3>
        <p className="text-sm text-muted">{format.dateTime(new Date(`${mock.day}T00:00:00.000Z`), { dateStyle: 'long', timeZone: 'UTC' })}</p>
        <div className="flex flex-wrap gap-2">
          <Badge>{t('mock')}</Badge>
          {mock.attemptNumber > 1 ? <Badge tone="neutral">{t('repetition')}</Badge> : null}
        </div>
      </div>
      {mock.isWhole && mock.result ? (
        <LevelsTable id={titleId} result={mock.result} />
      ) : (
        <p className="tabular-nums">{t('hoerenLesenOnly', { max: mock.points.hoerenLesenMax, points: mock.points['hoeren-lesen'] ?? 0 })}</p>
      )}
      <Link className="inline-block font-semibold text-brand-700 underline underline-offset-4 dark:text-brand-300" href={examPath('dtz-b1', 'mock', mock.id)}>
        {t('mockResult', { name: mock.form.title })}
      </Link>
    </Card>
  )
}
