'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useId, useRef, useState } from 'react'

import { Button, Card } from '@/components/ui'
import type { AttemptRecorder } from '@/features/shadowing/attempt-recorder'
import { problemOf, RequestProblem, type Problem } from '../../writing/request-problem'
import { SpokenRecorder } from '../practice/recorder'
import { sendTurn } from './requests'
import { MAX_TURN_LENGTH } from './rules'
import type { ConversationState, ConversationView, SendResult } from './types'

/** The page's name for one turn: sent again after a lost answer, the server keeps it once. */
const newTake = () => `turn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

/** Where the turn being written waits in this tab, so that a reload keeps it. */
const draftKey = (answer: number, index: number) => `vashabid:conversation:${answer}:${index}`

/**
 * The learner's next turn: typed, or said and written down by our speech service, then corrected and sent. What is in
 * the box stays there until the server has kept it.
 */
export function TurnComposer({ account, canTranscribe, conversation, createRecorder, onView, reload, task }: {
  account: number
  canTranscribe: boolean
  conversation: ConversationState
  createRecorder: () => AttemptRecorder
  onView: (next: { view: ConversationView | null }) => void
  reload: () => Promise<void>
  task: number
}) {
  const t = useTranslations('ExamConversation')
  const recorderTexts = useTranslations('ExamSpeakingPractice')
  const locale = useLocale()
  const boxId = useId()
  const index = conversation.turns.length
  const key = draftKey(conversation.id, index)
  const { recording } = conversation
  const [text, setText] = useState(() => (typeof window === 'undefined' ? '' : (window.sessionStorage.getItem(key) ?? '')))
  const [state, setState] = useState<'busy' | 'idle' | Exclude<SendResult['kind'], 'sent'> | Problem>('idle')
  const take = useRef<null | string>(null)

  // A transcript that has just come takes the place of what is in the box: the learner corrects it there.
  const heard = recording?.transcription === 'done' ? `${recording.id}:${recording.revision}` : null
  const [filledFrom, setFilledFrom] = useState<null | string>(null)
  if (heard && heard !== filledFrom) {
    setFilledFrom(heard)
    setText(recording?.text ?? '')
  }

  useEffect(() => {
    if (text === '') window.sessionStorage.removeItem(key)
    else window.sessionStorage.setItem(key, text)
  }, [key, text])

  async function send() {
    if (text.trim() === '') return
    take.current ??= newTake()
    setState('busy')
    try {
      const result = await sendTurn(account, task, { answer: conversation.id, index, recording: heard ? recording!.id : null, take: take.current, text })
      if (result.kind === 'sent') window.sessionStorage.removeItem(key)
      setState(result.kind === 'sent' ? 'idle' : result.kind)
      onView(result)
    } catch (error) {
      setState(problemOf(error))
    }
  }

  const isTranscribing = recording?.transcription === 'waiting' || recording?.transcription === 'running'
  return (
    <Card className="space-y-3 p-5">
      <label className="font-semibold text-foreground" htmlFor={boxId}>{t('compose.label')}</label>
      <p className="text-sm leading-6 text-muted">{canTranscribe ? t('compose.note') : t('compose.typeOnly')}</p>
      {canTranscribe ? (
        <SpokenRecorder answer={conversation.id} createRecorder={createRecorder} index={index} kind="turn" onSent={reload} startLabel={recording ? t('compose.recordAgain') : t('compose.record')} />
      ) : null}
      {isTranscribing ? <p className="leading-7 text-muted">{t('compose.transcribing')}</p> : null}
      {recording?.transcription === 'failed' ? <p className="font-semibold text-error dark:text-accent-300">{t('compose.transcriptFailed')}</p> : null}
      {heard ? (
        <>
          <p className="text-sm leading-6 text-muted">{t('compose.transcribed')} {recorderTexts('transcript.ss')}</p>
          {recording?.hasSound ? <audio aria-label={recorderTexts('transcript.yourRecording')} className="w-full" controls preload="none" src={`/${locale}/exam/practise/speaking/recordings/${recording.id}`} /> : null}
        </>
      ) : null}
      <textarea
        className="min-h-28 w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-lg leading-7 text-foreground"
        id={boxId}
        lang="de"
        maxLength={MAX_TURN_LENGTH}
        onChange={(event) => setText(event.target.value)}
        value={text}
      />
      <Button className="w-full" disabled={state === 'busy' || text.trim() === '' || isTranscribing} onClick={send} size="lg">{state === 'busy' ? t('compose.sending') : t('compose.send')}</Button>
      {state === 'other-copy' || state === 'closed' || state === 'not-taken' ? (
        <p className="font-semibold text-error dark:text-accent-300" role="alert">{t(`compose.problems.${state}`)}</p>
      ) : state !== 'idle' && state !== 'busy' ? (
        <RequestProblem problem={state} />
      ) : null}
    </Card>
  )
}
