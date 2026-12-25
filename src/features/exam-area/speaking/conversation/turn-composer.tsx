'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useId, useRef, useState } from 'react'

import { Button, Card } from '@/components/ui'
import type { AttemptRecorder } from '@/features/shadowing/attempt-recorder'
import { problemOf, RequestProblem, type Problem } from '../../writing/request-problem'
import { SpokenRecorder } from '../practice/recorder'
import { sendTurn } from './requests'
import { MAX_TURN_LENGTH } from './rules'
import type { ConversationState, ConversationView, SendResult } from './types'
import { examPath } from '@/features/exams/paths'

/** A turn that the server did not keep, because the conversation went on elsewhere or ended: shown outside the box. */
export interface Unsent {
  kind: 'closed' | 'other-copy'
  text: string
}
type Sent = { kind: Exclude<SendResult['kind'], 'not-taken'>; view: ConversationView | null }

/** The page's name for one turn: sent again after a lost answer, the server keeps it once. */
const newTake = () => `turn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

/**
 * The learner's next turn: typed, or said and written down by our speech service, then corrected and sent. The text is
 * the conversation's (`text`), so that it stays until the server has kept it, while the page is open: nothing is kept in
 * the browser. `heard`: the transcript in the box, which is sent with its recording.
 */
export function TurnComposer({ account, canTranscribe, conversation, createRecorder, heard, onSent, onText, reload, task, text }: {
  account: number
  canTranscribe: boolean
  conversation: ConversationState
  createRecorder: () => AttemptRecorder
  heard: null | string
  onSent: (result: Sent) => void
  onText: (text: string) => void
  reload: () => Promise<void>
  task: number
  text: string
}) {
  const t = useTranslations('ExamConversation')
  const recorderTexts = useTranslations('ExamSpeakingPractice')
  const locale = useLocale()
  const boxId = useId()
  const index = conversation.turns.length
  const { recording } = conversation
  const [state, setState] = useState<'busy' | 'idle' | 'not-taken' | Problem>('idle')
  const take = useRef<null | string>(null)

  async function send() {
    if (text.trim() === '') return
    take.current ??= newTake()
    setState('busy')
    try {
      const result = await sendTurn(account, task, { answer: conversation.id, index, recording: heard ? recording!.id : null, take: take.current, text })
      // Not taken: the text stays in the box, to be shortened.
      setState(result.kind === 'not-taken' ? 'not-taken' : 'idle')
      if (result.kind !== 'not-taken') onSent({ kind: result.kind, view: result.view })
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
          {recording?.hasSound ? <audio aria-label={recorderTexts('transcript.yourRecording')} className="w-full" controls preload="none" src={`/${locale}${examPath('dtz-b1', 'practise', 'speaking', 'recordings', recording.id)}`} /> : null}
        </>
      ) : null}
      <textarea
        className="min-h-28 w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-lg leading-7 text-foreground"
        id={boxId}
        lang="de"
        maxLength={MAX_TURN_LENGTH}
        onChange={(event) => onText(event.target.value)}
        value={text}
      />
      <Button className="w-full" disabled={state === 'busy' || text.trim() === '' || isTranscribing} onClick={send} size="lg">{state === 'busy' ? t('compose.sending') : t('compose.send')}</Button>
      {state === 'not-taken' ? (
        <p className="font-semibold text-error dark:text-accent-300" role="alert">{t('compose.problems.not-taken')}</p>
      ) : state !== 'idle' && state !== 'busy' ? (
        <RequestProblem problem={state} />
      ) : null}
    </Card>
  )
}
