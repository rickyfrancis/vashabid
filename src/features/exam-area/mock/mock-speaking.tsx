'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useActionState, useState } from 'react'

import { Button, Card } from '@/components/ui'
import { examParts } from '@/features/exam/parts'
import { sprechenCriteria } from '@/features/exam/scoring'
import { FormField } from '../form-field'
import { SpeakingScreen, type Names } from '../speaking/speaking-screen'
import type { SpeakingTaskView } from '../speaking/types'
import { useArrival } from '../speaking/use-arrival'
import { rateMockSprechen, type SprechenSheetState } from './actions'

/**
 * Sprechen of a mock exam with a partner (#151): the form's parts 1, 2 and 3 in order, about 16 minutes, no time to
 * prepare. The partner reads the examiner's lines and then gives points by the official criteria.
 */
export function MockSpeaking({ mock, tasks }: { mock: number; tasks: SpeakingTaskView[] }) {
  const t = useTranslations('ExamMock.speaking')
  const [index, setIndex] = useState(0)
  const [names, setNames] = useState<Names>({ A: '', B: '' })
  // Part 2 is one turn for both: A talks about the first task's photo, B about the second's.
  const turns = tasks.reduce<{ forB?: SpeakingTaskView; task: SpeakingTaskView }[]>((all, task) => {
    const last = all.at(-1)
    if (task.part === 'sprechen-2' && last?.task.part === 'sprechen-2' && !last.forB) last.forB = task
    else all.push({ task })
    return all
  }, [])
  const turn = turns[index]

  if (!turn) return <SprechenSheet mock={mock} />
  const { forB, task } = turn
  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold text-muted">
        {t('partOf', { number: index + 1, total: turns.length })} <span lang="de">{examParts[task.part].label}</span>
      </p>
      <SpeakingScreen
        key={task.id}
        mock={{
          forB,
          id: mock,
          names,
          onFinished: (given) => {
            setNames(given)
            setIndex(index + 1)
          },
        }}
        nextTaskId={null}
        task={task}
      />
    </div>
  )
}

const criterionKeys = Object.keys(sprechenCriteria) as (keyof typeof sprechenCriteria)[]

/** The points the partner gives, criterion by criterion; their sum is Sprechen's points. */
function SprechenSheet({ mock }: { mock: number }) {
  const t = useTranslations('ExamMock.speaking')
  const locale = useLocale()
  const heading = useArrival<HTMLHeadingElement>()
  const [state, rate, rating] = useActionState<SprechenSheetState, FormData>(rateMockSprechen.bind(null, mock, locale), { status: 'idle' })
  return (
    <Card className="space-y-4 p-5">
      <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground outline-none" ref={heading} tabIndex={-1}>{t('sheetTitle')}</h1>
      <p className="leading-7">{t('sheetIntro')}</p>
      <form action={rate} className="grid gap-3 sm:grid-cols-2" noValidate>
        {criterionKeys.map((criterion) => (
          <FormField
            defaultValue={state.status === 'invalid' ? state.values[criterion] : ''}
            hint={t('upTo', { max: sprechenCriteria[criterion] })}
            inputMode="decimal"
            key={criterion}
            label={t(`criteria.${criterion}`)}
            name={criterion}
            required
          />
        ))}
        <div className="space-y-2 sm:col-span-2">
          <Button disabled={rating} size="lg" type="submit">{t(rating ? 'saving' : 'save')}</Button>
          {state.status === 'invalid' && !rating ? <p className="font-semibold text-error dark:text-accent-300" role="alert">{t('invalid')}</p> : null}
        </div>
      </form>
    </Card>
  )
}
