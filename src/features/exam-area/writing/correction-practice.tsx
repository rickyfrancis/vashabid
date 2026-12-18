'use client'

import { Check } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useId, useState } from 'react'

import { Button } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import { problemOf, RequestProblem, type Problem } from './request-problem'
import { practiseCorrection, takeBackCorrection } from './requests'
import type { CorrectionPractice, WritingView } from './types'

/** What the page of a letter gives each correction of a graded letter to practise it (#147). */
export interface PracticeContext {
  account: number
  letter: number
  /** Shows what the server has then. */
  onView: (view: null | WritingView) => void
  practice: CorrectionPractice[]
  task: number
  topics: WritingView['topics']
}

/** The link to a grammar topic's page and its exercises. */
export function TopicLink({ topic }: { topic: { name: string; slug: string } }) {
  const t = useTranslations('ExamWriting.practice')
  return (
    <Link className="inline-block text-sm font-semibold text-brand-700 underline underline-offset-4 dark:text-brand-300" href={`/grammar/${topic.slug}#exercises`}>
      {t.rich('topic', { name: topic.name, topic: (chunks) => <span lang="de">{chunks}</span> })}
    </Link>
  )
}

/**
 * "Practise this", and once it is a card, "Take back" in the same place, so that the focus stays. Without a topic from
 * the AI the learner may choose one; for a card that is sent at once.
 */
export function CorrectionPracticeControls({ context, index }: { context: PracticeContext; index: number }) {
  const t = useTranslations('ExamWriting.practice')
  const choiceId = useId()
  const { account, letter, onView, task, topics } = context
  const practice = context.practice[index]
  const [chosen, setChosen] = useState(practice?.choosable && practice.topic ? String(practice.topic.id) : '')
  const [state, setState] = useState<'busy' | 'idle' | Problem>('idle')
  if (!practice) return null

  const topicOf = (value: string) => (value === '' ? null : Number(value))
  async function send(request: () => Promise<null | WritingView>) {
    setState('busy')
    try {
      onView(await request())
      setState('idle')
    } catch (error) {
      setState(problemOf(error))
    }
  }
  const toggle = () =>
    send(() => (practice.card ? takeBackCorrection(account, task, letter, index) : practiseCorrection(account, task, letter, index, topicOf(chosen))))
  const choose = (value: string) => {
    setChosen(value)
    if (practice.card) void send(() => practiseCorrection(account, task, letter, index, topicOf(value)))
  }

  return (
    <div className="space-y-2 pt-2">
      {practice.topic ? <TopicLink topic={practice.topic} /> : null}
      {practice.choosable && topics.length > 0 ? (
        <div>
          <label className="mb-1 block text-sm font-semibold text-foreground" htmlFor={choiceId}>{t('choose')}</label>
          <select
            className="min-h-11 w-full max-w-sm rounded-xl border border-border bg-surface px-3 text-foreground"
            disabled={state === 'busy'}
            id={choiceId}
            onChange={(event) => choose(event.target.value)}
            value={chosen}
          >
            <option value="">{t('none')}</option>
            {topics.map(({ id, name }) => (
              <option key={id} lang="de" value={id}>{name}</option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={state === 'busy'} onClick={toggle} size="sm" variant={practice.card ? 'ghost' : 'secondary'}>
          {t(practice.card ? 'takeBack' : 'practise')}
        </Button>
        <p className="flex items-center gap-1 text-sm font-semibold text-success" role="status">
          {practice.card ? (
            <>
              <Check aria-hidden="true" size={16} />
              {t('inReview')}
            </>
          ) : null}
        </p>
      </div>
      {state === 'idle' || state === 'busy' ? null : <RequestProblem problem={state} />}
    </div>
  )
}
