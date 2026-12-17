import { useLocale, useTranslations } from 'next-intl'

import { Button, Card } from '@/components/ui'
import { examParts, examTopics } from '@/features/exam/parts'
import { ExamPageFrame } from '../exam-page-frame'
import { minutesUnderExamConditions } from '../item-tasks/rules'
import type { ItemTaskView } from '../item-tasks/types'
import { BeginForm } from './begin-form'
import { isReadingPart } from './types'

/** Before a reading task begins: with explanations or against the clock. What is in the task comes after that. */
export function BeginPageContent({ task }: { task: ItemTaskView }) {
  const t = useTranslations('ExamReading.begin')
  const practise = useTranslations('ExamArea.practise')
  const items = useTranslations('ExamItems')
  const locale = useLocale()
  const ways = [...(task.again > 0 ? (['again'] as const) : []), 'practice', 'exam'] as const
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
        {ways.map((way, index) => (
          <Card className="p-4" key={way}>
            <BeginForm failed={items('endFailed')} locale={locale} task={task.id} way={way}>
              <p className="leading-7" id={`${way}-hint`}>{t(`${way}Hint`, { minutes: minutesUnderExamConditions[task.part] ?? 0 })}</p>
              <Button aria-describedby={`${way}-hint`} className="w-full" size="lg" type="submit" variant={index === 0 ? 'primary' : 'secondary'}>
                {t(way, { count: task.again })}
              </Button>
            </BeginForm>
          </Card>
        ))}
      </div>
    </ExamPageFrame>
  )
}
