import { useLocale, useTranslations } from 'next-intl'

import { Button, Card } from '@/components/ui'
import { examParts, examTopics } from '@/features/exam/parts'
import { ExamPageFrame } from '../exam-page-frame'
import { clockOf } from '../item-tasks/attempt-controls'
import { listeningTime } from '../item-tasks/rules'
import type { ItemTaskView } from '../item-tasks/types'
import { BeginForm } from './begin-form'

/** Before a listening task begins (#146): as practice, or as in the exam with its times. The task comes after that. */
export function BeginListeningContent({ seconds, task }: { seconds: number; task: ItemTaskView }) {
  const t = useTranslations('ExamListening.begin')
  const practise = useTranslations('ExamArea.practise')
  const items = useTranslations('ExamItems')
  const locale = useLocale()
  const ways = [...(task.again > 0 ? (['again'] as const) : []), 'practice', 'exam'] as const
  const { answeringMs, readingMs, recordingMs } = listeningTime(task.part, seconds)

  return (
    <ExamPageFrame
      intro={
        <>
          <span className="block">{practise(`parts.${task.part}` as 'parts.hoeren-1')}</span>
          <span className="block">{t('topic')} <span lang="de">{examTopics[task.topic]}</span></span>
        </>
      }
      title={examParts[task.part].label}
    >
      {task.timesDone > 0 ? <p>{t('doneBefore', { count: task.timesDone })}</p> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        {ways.map((way, index) => (
          <Card className="p-4" key={way}>
            <BeginForm failed={items('endFailed')} locale={locale} task={task.id} way={way}>
              <p className="leading-7" id={`${way}-hint`}>
                {t(`${way}Hint`, { answering: clockOf(answeringMs), reading: clockOf(readingMs), recording: clockOf(recordingMs) })}
              </p>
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
