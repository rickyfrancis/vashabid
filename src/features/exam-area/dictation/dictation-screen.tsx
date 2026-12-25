'use client'

import { Check, X } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useCallback, useId, useState } from 'react'

import { PlayerProgress } from '@/components/player/player-frame'
import { InAnswerBar, InBar, useInPlayer, TaskTitle } from '@/components/player/task-player'
import { Button, buttonStyles } from '@/components/ui'
import { examParts, examTopics } from '@/features/exam/parts'
import { Link } from '@/features/i18n/navigation'
import { cn } from '@/lib/cn'
import { askServer } from '../item-tasks/ask-server'
import { PracticePlayer } from '../listening/player'
import { PracticeControls } from '../listening/recording-controls'
import { useOwnAudioPolicy } from '../listening/use-own-audio-policy'
import type { CheckedWord } from './check'
import type { CheckReply } from './routes.server'
import type { CheckedSentence, DictationView } from './types'
import { examPath } from '@/features/exams/paths'

/**
 * Dictation of a checked listening task (#146): each sentence with its clip, to play as often as one likes and slower,
 * and a field to write it in. The check says word by word what was right; the sentence itself comes with it.
 */
export function DictationScreen({ view }: { view: DictationView }) {
  const t = useTranslations('ExamDictation')
  useOwnAudioPolicy()
  const [done, setDone] = useState(() => new Set(view.sentences.flatMap(({ checked, index }) => (checked ? [index] : []))))
  const onChecked = useCallback((index: number) => setDone((all) => (all.has(index) ? all : new Set(all).add(index))), [])
  const total = view.sentences.length

  return (
    <div className="space-y-4">
      <InBar><PlayerProgress done={done.size} label={t('progress', { done: done.size, total })} total={total} /></InBar>
      <div className="space-y-1">
        <TaskTitle className="font-display text-2xl font-semibold tracking-tight text-foreground">
          {t('title')} <span className="text-base font-normal text-muted" lang="de">({examParts[view.part].label}: {examTopics[view.topic]})</span>
        </TaskTitle>
        <p className="leading-7 text-muted">{t('intro')}</p>
      </div>
      {view.sentences.map((sentence) => (
        <Sentence key={sentence.index} {...sentence} onChecked={onChecked} task={view.id} />
      ))}
      <InAnswerBar>
        <div className="grid gap-2 sm:grid-cols-2">
          <Link className={buttonStyles({ size: 'lg', variant: 'secondary' })} href={examPath('dtz-b1', 'practise', 'dictation')}>{t('allDictations')}</Link>
          <Link className={buttonStyles({ size: 'lg', variant: 'ghost' })} href={examPath('dtz-b1', 'practise')}>{t('toPractise')}</Link>
        </div>
      </InAnswerBar>
    </div>
  )
}

function Sentence({ checked: before, index, number, onChecked, seconds, task }: DictationView['sentences'][number] & { onChecked: (index: number) => void; task: number }) {
  const t = useTranslations('ExamDictation')
  const locale = useLocale()
  const titleId = useId()
  const fieldId = useId()
  const inPlayer = useInPlayer()
  // In the player its room is kept while the clip loads, so that nothing below moves.
  const Recording = inPlayer ? PracticeControls : PracticePlayer
  const [given, setGiven] = useState(before?.given ?? '')
  const [checked, setChecked] = useState<CheckedSentence | null>(before)
  const [state, setState] = useState<'checking' | 'failed' | 'idle' | 'signed-out'>('idle')

  async function check() {
    setState('checking')
    const reply = await askServer<CheckReply>(`/${locale}${examPath('dtz-b1', 'practise', 'dictation', task, 'check')}`, {
      body: JSON.stringify({ given, sentence: index }),
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
    }).catch(() => null)
    if (reply?.kind === 'checked') {
      setChecked(reply.checked)
      onChecked(index)
      return setState('idle')
    }
    setState(reply?.kind === 'signed-out' ? 'signed-out' : 'failed')
  }

  return (
    <section aria-labelledby={titleId} className={inPlayer ? 'ds-pl-question' : 'space-y-3 rounded-2xl border border-border bg-surface-raised p-4'}>
      <h2 className="font-semibold text-foreground" id={titleId}>{t('sentence', { number })}</h2>
      <Recording seconds={seconds} url={`/${locale}${examPath('dtz-b1', 'practise', 'dictation', task, 'clip', index)}`} />
      <form
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault()
          if (state !== 'checking' && given.trim()) void check()
        }}
      >
        <label className="block font-semibold text-foreground" htmlFor={fieldId}>{t('yourText')}</label>
        <textarea
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          className="ui-field block min-h-20 w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-lg text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          id={fieldId}
          lang="de"
          maxLength={400}
          onChange={(event) => setGiven(event.target.value)}
          rows={2}
          spellCheck={false}
          value={given}
        />
        <Button disabled={state === 'checking' || !given.trim()} size="lg" type="submit">
          {t(state === 'checking' ? 'checking' : 'check')}
        </Button>
        {state === 'failed' || state === 'signed-out' ? (
          <p className="font-semibold text-error dark:text-accent-300" role="alert">{t(state === 'failed' ? 'failed' : 'signedOut')}</p>
        ) : null}
      </form>
      {checked ? <Result checked={checked} /> : null}
    </section>
  )
}

function Result({ checked }: { checked: CheckedSentence }) {
  const t = useTranslations('ExamDictation')
  const listId = useId()
  return (
    <div aria-live="polite" className="space-y-2 border-t border-border pt-3">
      <p className={cn('flex items-center gap-1 font-semibold', checked.isRight ? 'text-success dark:text-brand-200' : 'text-error dark:text-accent-300')}>
        {checked.isRight ? <Check aria-hidden="true" size={18} /> : <X aria-hidden="true" size={18} />}
        <span>{t(checked.isRight ? 'right' : 'wrong')}</span>
      </p>
      <p className="text-lg leading-8 text-foreground" lang="de">{checked.sentence}</p>
      <h3 className="text-sm font-semibold text-muted" id={listId}>{t('wordByWord')}</h3>
      <ul aria-labelledby={listId} className="flex flex-wrap gap-2">
        {checked.words.map((word, position) => (
          <Word key={position} word={word} />
        ))}
      </ul>
    </div>
  )
}

const markStyles: Record<CheckedWord['mark'], string> = {
  added: 'border-error text-error line-through dark:border-accent-300 dark:text-accent-300',
  capital: 'border-error bg-error/10 text-foreground dark:border-accent-300',
  hint: 'border-accent-500 bg-accent-50 text-foreground dark:bg-accent-950',
  missing: 'border-dashed border-error text-error dark:border-accent-300 dark:text-accent-300',
  right: 'border-border text-foreground',
  wrong: 'border-error bg-error/10 text-foreground dark:border-accent-300',
}

/** A word as it was written, and what is to say about it; a right one says so only to a screen reader. */
function Word({ word: { given, hints, mark, written } }: { word: CheckedWord }) {
  const t = useTranslations('ExamDictation')
  const shown = mark === 'missing' ? written : given
  const note =
    mark === 'wrong'
      ? t('marks.wrong', { word: written ?? '' })
      : mark === 'capital'
        ? [t('marks.capital', { word: written ?? '' }), ...hints.map((hint) => t(`hints.${hint}`))].join(', ')
        : mark === 'hint'
          ? [t('marks.right'), ...hints.map((hint) => t(`hints.${hint}`))].join(', ')
          : t(`marks.${mark}`)
  return (
    <li className={cn('rounded-lg border px-2 py-1', markStyles[mark])}>
      <span lang="de">{shown}</span>
      <span className="sr-only">: </span>
      <span className={mark === 'right' ? 'sr-only' : 'ml-1 text-xs text-muted'}>{note}</span>
    </li>
  )
}
