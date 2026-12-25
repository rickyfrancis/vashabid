'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useId, useRef, useState } from 'react'

import { Button } from '@/components/ui'
import { problemOf, RequestProblem, type Problem } from '../../writing/request-problem'
import { correctTranscript } from './requests'
import type { RecordingView } from './types'
import { examPath } from '@/features/exams/paths'

const newRevision = () => `rev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

/**
 * The transcript of one answer, with its recording beside it to correct it. Only a confirmed text is graded. A text
 * changed in another window meanwhile is shown next to this one: the learner chooses, nothing is overwritten unasked.
 */
export function TranscriptEditor({ account, onSaved, recording }: { account: number; onSaved: () => Promise<void> | void; recording: RecordingView }) {
  const t = useTranslations('ExamSpeakingPractice.transcript')
  const locale = useLocale()
  const boxId = useId()
  const noteId = useId()
  const [text, setText] = useState(recording.text ?? '')
  const [base, setBase] = useState(recording.revision)
  const [other, setOther] = useState<null | { revision: null | string; text: string }>(null)
  const [state, setState] = useState<'busy' | 'closed' | 'idle' | 'not-taken' | Problem>('idle')
  /**
   * The revision of a save whose answer is still out: sent again with it, a save that arrived without its answer is
   * recognised by the server, and not taken for another window's (fix 1). Changed text keeps it too: whichever text the
   * server has, it is this window's.
   */
  const pending = useRef<null | string>(null)

  async function save(from = base) {
    setState('busy')
    pending.current ??= newRevision()
    try {
      const result = await correctTranscript(account, { base: from, recording: recording.id, revision: pending.current, text })
      pending.current = null
      if (result.kind === 'other-copy') {
        setOther({ revision: result.revision, text: result.text })
        setBase(result.revision)
        return setState('idle')
      }
      setOther(null)
      setState(result.kind === 'saved' ? 'idle' : result.kind)
      if (result.kind === 'saved') await onSaved()
    } catch (error) {
      setState(problemOf(error))
    }
  }

  return (
    <div className="space-y-3">
      {recording.hasSound ? (
        <audio aria-label={t('yourRecording')} className="w-full" controls preload="none" src={`/${locale}${examPath('dtz-b1', 'practise', 'speaking', 'recordings', recording.id)}`} />
      ) : (
        <p className="text-sm text-muted">{t('soundGone')}</p>
      )}
      <div className="space-y-1 text-sm leading-6 text-muted" id={noteId}>
        <p>{t('note')}</p>
        <p>{t('ss')}</p>
      </div>
      <label className="block font-semibold text-foreground" htmlFor={boxId}>{t('label')}</label>
      <textarea
        aria-describedby={noteId}
        className="min-h-32 w-full rounded-xl border border-border-strong bg-surface p-3 text-lg leading-7 text-foreground"
        id={boxId}
        lang="de"
        onChange={(event) => setText(event.target.value)}
        spellCheck={false}
        value={text}
      />
      {other ? (
        <div className="space-y-2 rounded-xl border border-warning p-3">
          <p className="font-semibold" role="alert">{t('otherCopy')}</p>
          <p className="break-words text-lg leading-7" lang="de">{other.text}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button disabled={state === 'busy'} onClick={() => save(other.revision)}>{t('keepMine')}</Button>
            <Button
              disabled={state === 'busy'}
              onClick={() => {
                setText(other.text)
                setOther(null)
              }}
              variant="secondary"
            >
              {t('takeOther')}
            </Button>
          </div>
        </div>
      ) : (
        <Button className="w-full" disabled={state === 'busy' || text.trim() === ''} onClick={() => save()} size="lg">{t('confirm')}</Button>
      )}
      {state === 'not-taken' || state === 'closed' ? <p className="font-semibold text-error dark:text-accent-300" role="alert">{t(state === 'closed' ? 'closed' : 'notTaken')}</p> : null}
      {state !== 'idle' && state !== 'busy' && state !== 'not-taken' && state !== 'closed' ? <RequestProblem problem={state} /> : null}
    </div>
  )
}
