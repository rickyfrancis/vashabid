import { useLocale, useTranslations } from 'next-intl'

import { Button, Card } from '@/components/ui'
import { examParts, examTopics } from '@/features/exam/parts'
import { ExamPageFrame } from '../exam-page-frame'
import { minutesUnderExamConditions } from '../item-tasks/rules'
import type { ItemTaskView } from '../item-tasks/types'
import { beginReading } from './actions'
import { isReadingPart } from './types'

/** Before a reading task begins: with explanations or against the clock. What is in the task comes after that. */
export function BeginPageContent({ task }: { task: ItemTaskView }) {
  const t = useTranslations('ExamReading.begin')
  const practise = useTranslations('ExamArea.practise')
  const locale = useLocale()
  const part = examParts[task.part].label

  return (
    <ExamPageFrame
      intro={
        <>
          {isReadingPart(task.part) ? <span className="block">{practise(`parts.${task.part}`)}</span> : null}
          <span className="block">{t('topic')} <span lang="de">{examTopics[task.topic]}</span></span>
        </>
      }
      title={part}
    >
      {task.timesDone > 0 ? <p>{t('doneBefore', { count: task.timesDone })}</p> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        {(['practice', 'exam'] as const).map((mode) => (
          <Card className="p-4" key={mode}>
            <form action={beginReading.bind(null, task.id, mode, locale)} className="flex h-full flex-col justify-between gap-3">
              <p className="leading-7" id={`${mode}-hint`}>{t(`${mode}Hint`, { minutes: minutesUnderExamConditions[task.part] ?? 0 })}</p>
              <Button aria-describedby={`${mode}-hint`} className="w-full" size="lg" type="submit" variant={mode === 'practice' ? 'primary' : 'secondary'}>{t(mode)}</Button>
            </form>
          </Card>
        ))}
      </div>
    </ExamPageFrame>
  )
}
