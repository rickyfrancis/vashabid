import { useTranslations } from 'next-intl'

import { Card } from '@/components/ui'
import { examParts, examTopics } from '@/features/exam/parts'
import { Link } from '@/features/i18n/navigation'
import { ExamPageFrame } from '../exam-page-frame'
import type { DictationTask } from './types'
import { examPath } from '@/features/exams/paths'

/** Every checked task of Hören 1 and 2 whose sentences can be practised as dictation (#146). */
export function DictationList({ tasks }: { tasks: DictationTask[] }) {
  const t = useTranslations('ExamDictation')
  return (
    <ExamPageFrame intro={t(tasks.length > 0 ? 'listIntro' : 'none')} title={t('title')}>
      {tasks.length > 0 ? (
        <Card className="px-4">
          <ul className="divide-y divide-border">
            {tasks.map(({ id, part, right, sentences, topic }) => (
              <li key={id}>
                <Link className="flex min-h-12 items-center justify-between gap-3 py-2" href={examPath('dtz-b1', 'practise', 'dictation', id)}>
                  <span className="font-semibold text-foreground underline underline-offset-4" lang="de">{examParts[part].label}: {examTopics[topic]}</span>
                  <span className="shrink-0 text-sm text-muted">{t('sentencesRight', { right, total: sentences })}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </ExamPageFrame>
  )
}
