'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useActionState, useState } from 'react'

import { TaskTitle } from '@/components/player/task-player'
import { Button, buttonStyles, Card } from '@/components/ui'
import { examParts } from '@/features/exam/parts'
import { sprechenCriteria } from '@/features/exam/scoring'
import { FormField } from '../form-field'
import { SpeakingScreen, type Names } from '../speaking/speaking-screen'
import type { SpeakingTaskView } from '../speaking/types'
import { useArrival } from '../speaking/use-arrival'
import { rateMockSprechen, type SprechenSheetState } from './actions'
import { spokenPartMax } from './rules'
import type { SprechenAlone } from './types'
import { examPath } from '@/features/exams/paths'

/**
 * Sprechen of a mock exam (#151), with a partner or alone. With a partner: the form's parts 1, 2 and 3 in order, about
 * 16 minutes, no time to prepare; the partner reads the examiner's lines and then gives points by the official criteria.
 * Alone: parts 1 and 2 recorded (#149), each on a page of its own.
 */
export function MockSpeaking({ alone, mock, tasks }: { alone: null | SprechenAlone; mock: number; tasks: SpeakingTaskView[] }) {
  const t = useTranslations('ExamMock.speaking')
  const [mode, setMode] = useState<'alone' | 'partner' | null>(
    !alone ? 'partner' : alone.parts.some(({ state }) => state !== 'not-begun') ? 'alone' : null,
  )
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

  if (mode === null) return <ChooseMode onChoose={setMode} />
  if (mode === 'alone' && alone) return <AloneParts alone={alone} mock={mock} onPartner={() => setMode('partner')} />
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
      <TaskTitle className="font-display text-3xl font-semibold tracking-tight text-foreground outline-none" ref={heading} tabIndex={-1}>{t('sheetTitle')}</TaskTitle>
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

/** With a partner, all of Sprechen; alone, parts 1 and 2 with recordings. */
function ChooseMode({ onChoose }: { onChoose: (mode: 'alone' | 'partner') => void }) {
  const t = useTranslations('ExamMock.speaking')
  const heading = useArrival<HTMLHeadingElement>()
  return (
    <div className="space-y-4">
      <TaskTitle className="font-display text-3xl font-semibold tracking-tight text-foreground outline-none" ref={heading} tabIndex={-1}>{t('chooseTitle')}</TaskTitle>
      <Card className="space-y-3 p-5">
        <p className="leading-7">{t('linkIntro')}</p>
        <Button className="w-full" onClick={() => onChoose('partner')} size="lg">{t('partner')}</Button>
      </Card>
      <Card className="space-y-3 p-5">
        <p className="leading-7">{t('aloneChoice')}</p>
        <Button className="w-full" onClick={() => onChoose('alone')} size="lg" variant="secondary">{t('alone')}</Button>
      </Card>
    </div>
  )
}

/**
 * Parts 1 and 2 done alone, each on its record page. Those are plain links: the browser loads the page, and with it its
 * leave to use the microphone.
 */
function AloneParts({ alone, mock, onPartner }: { alone: SprechenAlone; mock: number; onPartner: () => void }) {
  const t = useTranslations('ExamMock.speaking')
  const locale = useLocale()
  const heading = useArrival<HTMLHeadingElement>()
  return (
    <div className="space-y-4">
      <TaskTitle className="font-display text-3xl font-semibold tracking-tight text-foreground outline-none" ref={heading} tabIndex={-1}>{t('aloneTitle')}</TaskTitle>
      <p className="leading-7">{t('aloneChoice')}</p>
      <ol className="space-y-3">
        {alone.parts.map(({ part, points, state, task }) => (
          <li key={part}>
            <Card className="space-y-2 p-5">
              <p className="font-semibold text-foreground" lang="de">{examParts[part].label}</p>
              <p className="text-sm text-muted">{t(`states.${state}`, { max: spokenPartMax[part], points: points ?? 0 })}</p>
              <a className={buttonStyles({ className: 'w-full', variant: state === 'not-begun' ? 'primary' : 'secondary' })} href={`/${locale}${examPath('dtz-b1', 'mock', mock, 'speaking', task, 'record')}`}>
                {t('record', { part: examParts[part].label })}
              </a>
            </Card>
          </li>
        ))}
      </ol>
      <Card className="space-y-3 p-5">
        <p className="leading-7">{t('part3')}</p>
        <Button className="w-full" onClick={onPartner} variant="secondary">{t('partner')}</Button>
      </Card>
    </div>
  )
}
