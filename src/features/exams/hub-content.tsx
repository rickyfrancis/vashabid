import { useFormatter, useTranslations } from 'next-intl'

import { ListGroup, ListRow } from '@/components/ds'
import { ExamPageFrame } from '@/features/exam-area/exam-page-frame'
import type { HubExam } from './hub.server'
import { exams } from './registry'

const dated = { 'dtz-b1': 'examOn', lid: 'testOn' } as const

/** The exams an account may use, each with what is next, leading to its home (#215). */
export function ExamsHubContent({ shown }: { shown: readonly HubExam[] }) {
  const t = useTranslations('ExamHub')
  const format = useFormatter()

  return (
    <ExamPageFrame title={t('title')}>
      <ListGroup>
        {shown.map(({ key, next }) => (
          <ListRow
            description={next ? t(dated[key], { date: format.dateTime(new Date(`${next}T00:00:00.000Z`), { dateStyle: 'long', timeZone: 'UTC' }) }) : t('noDate')}
            href={exams[key].home}
            key={key}
            title={<span lang="de">{exams[key].name}</span>}
          />
        ))}
      </ListGroup>
    </ExamPageFrame>
  )
}
