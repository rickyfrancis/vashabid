'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'

import { useInPlayer, TaskTitle } from '@/components/player/task-player'
import { Button, Card } from '@/components/ui'
import { examParts } from '@/features/exam/parts'
import { Link } from '@/features/i18n/navigation'
import { BrowserRecorder } from '@/features/shadowing/browser-recorder'
import type { AttemptRecorder } from '@/features/shadowing/attempt-recorder'
import { useClockTime } from '@/features/voice-samples/voice-samples'
import { useOwnPolicy } from '@/features/voice-samples/use-own-policy'
import { ActionButton } from '../../writing/action-button'
import { ConsentQuestion } from '../../writing/consent-question'
import { UnsavedGuard } from '../../player/unsaved-guard'
import { PartHeading } from '../../writing/part-heading'
import { problemOf, RequestProblem, type Problem } from '../../writing/request-problem'
import { SayItBetter, SpokenGrade } from '../practice/feedback'
import { ConversationFeedbackView } from './conversation-feedback'
import { PartnerModeLink } from './partner-mode-link'
import { beginConversation, endConversation, gradeConversationAgain, handInConversation, readConversation } from './requests'
import { CONVERSATIONS_PER_DAY } from './rules'
import { TurnComposer, type Unsent } from './turn-composer'
import { TurnList } from './turn-list'
import type { ConversationState, ConversationView, PartnerOffer } from './types'
import { examPath } from '@/features/exams/paths'

/** How often the page asks while something is on its way: the partner's turn, a transcript or a grade. */
const ASK_EVERY_MS = 1_500

const isOnItsWay = (state: null | string | undefined) => state === 'waiting' || state === 'running'

function waitsFor(conversation: ConversationState | null): boolean {
  if (!conversation) return false
  // Once it ended, a partner's turn that waits is asked for no more; one on its way was paid for and comes (fix 1, 3).
  const last = conversation.turns.at(-1)?.state
  const partnerComes = conversation.ending ? last === 'running' : isOnItsWay(last)
  if (isOnItsWay(conversation.state) || partnerComes || isOnItsWay(conversation.recording?.transcription)) return true
  return conversation.feedback?.again.some(({ transcription }) => isOnItsWay(transcription)) ?? false
}

/**
 * A task of *Sprechen* Teil 3 practised with the AI partner (#155): the sheet, then the conversation, turn by turn, typed
 * or said, then feedback. Nobody waits on a request: the page asks now and then while the partner's turn is on its way.
 */
export function ConversationScreen({ account, createRecorder = () => new BrowserRecorder(), view: first }: {
  account: number
  createRecorder?: () => AttemptRecorder
  view: ConversationView
}) {
  useOwnPolicy()
  const t = useTranslations('ExamConversation')
  const [view, setView] = useState(first)
  const [offer, setOffer] = useState<PartnerOffer>(first.offer)
  // After a conversation: the learner chooses again who begins the next one.
  const [isStarting, setIsStarting] = useState(false)
  const { conversation, task } = view
  const isWaiting = waitsFor(conversation)

  const show = (next: { view: ConversationView | null }) => {
    if (next.view) {
      setView(next.view)
      setOffer(next.view.offer)
      setIsStarting(false)
    }
  }
  const inPlayer = useInPlayer()
  const reload = async () => show(await readConversation(account, task.id))

  useEffect(() => {
    if (!isWaiting) return
    const timer = setInterval(() => void readConversation(account, task.id).then(show, () => {}), ASK_EVERY_MS)
    return () => clearInterval(timer)
  }, [account, isWaiting, task.id])

  return (
    <div className="space-y-6">
      <nav className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {inPlayer ? null : <Link className="font-semibold text-brand-800 underline underline-offset-4 dark:text-brand-200" href={examPath('dtz-b1', 'practise')}>{t('toPractise')}</Link>}
        <PartnerModeLink task={task.id} />
      </nav>
      <header className="space-y-2">
        {inPlayer ? null : <p className="text-sm font-semibold text-muted" lang="de">{examParts['sprechen-3'].label}</p>}
        <TaskTitle className="font-display text-3xl font-semibold text-foreground" lang="de">{task.title}</TaskTitle>
        <p className="leading-7">{t('intro')}</p>
      </header>
      <TaskSheet task={task} />
      {!conversation || isStarting ? (
        <Start account={account} offer={offer} onOffer={setOffer} onView={show} task={task.id} />
      ) : conversation.state === 'draft' ? (
        <Conversation account={account} canTranscribe={view.canTranscribe} conversation={conversation} createRecorder={createRecorder} onView={show} reload={reload} task={task.id} />
      ) : (
        <Afterwards account={account} conversation={conversation} createRecorder={createRecorder} offer={offer} onAgain={() => setIsStarting(true)} onOffer={setOffer} onView={show} reload={reload} task={task.id} />
      )}
    </div>
  )
}

function TaskSheet({ task }: { task: ConversationView['task'] }) {
  const t = useTranslations('ExamConversation')
  return (
    <Card className="space-y-3 p-5">
      {task.situation ? (
        <>
          <h2 className="font-semibold text-foreground">{t('situation')}</h2>
          <p className="leading-7" lang="de">{task.situation}</p>
        </>
      ) : null}
      <h2 className="font-semibold text-foreground" id="conversation-points">{t('sheet')}</h2>
      <ul aria-labelledby="conversation-points" className="flex flex-wrap gap-2" lang="de">
        {task.points.map((point) => <li className="rounded-full border border-border-strong px-3 py-1" key={point}>{point}</li>)}
      </ul>
      {task.examiner.length > 0 ? (
        <div className="space-y-1">
          <p className="text-sm font-semibold text-muted">{t('examiner')}</p>
          {task.examiner.map((line) => <p className="leading-7" key={line} lang="de">{line}</p>)}
        </div>
      ) : null}
    </Card>
  )
}

type OnView = (next: { view: ConversationView | null }) => void

/** Before a conversation: without AI why not, without the agreement the question, else who begins. */
function Start({ account, offer, onOffer, onView, task }: { account: number; offer: PartnerOffer; onOffer: (offer: PartnerOffer) => void; onView: OnView; task: number }) {
  const t = useTranslations('ExamConversation')
  const [declined, setDeclined] = useState(false)
  const [state, setState] = useState<'busy' | 'idle' | 'per-day' | Problem>('idle')

  if (offer.kind === 'unavailable' || declined) {
    return (
      <Card className="space-y-3 p-5">
        <p className="leading-7">{declined ? t('declined') : offer.kind === 'unavailable' && offer.reason === 'now' ? t('unavailableNow') : t('unavailable')}</p>
        <PartnerModeLink task={task} />
      </Card>
    )
  }
  if (offer.kind === 'ask') {
    return (
      <div className="space-y-3">
        <ConsentQuestion account={account} namespace="ExamConversation" onAgreed={() => onOffer({ kind: 'agreed', provider: offer.provider })} onDecline={() => setDeclined(true)} provider={offer.provider} />
        <PartnerModeLink task={task} />
      </div>
    )
  }

  async function begin(opener: 'learner' | 'partner') {
    setState('busy')
    try {
      const result = await beginConversation(account, task, opener)
      setState(result.kind === 'refused' && result.reason === 'per-day' ? 'per-day' : 'idle')
      // Refused: the learner stays here to read why, whatever their conversation before was (fix 1, 1).
      if (result.kind === 'refused') {
        if (result.view) onOffer(result.view.offer)
      } else onView(result)
    } catch (error) {
      setState(problemOf(error))
    }
  }
  return (
    <Card className="space-y-3 p-5">
      <h2 className="font-display text-2xl font-semibold text-foreground">{t('begin.title')}</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button disabled={state === 'busy'} onClick={() => begin('learner')} size="lg">{t('begin.learner')}</Button>
        <Button disabled={state === 'busy'} onClick={() => begin('partner')} size="lg" variant="secondary">{t('begin.partner')}</Button>
      </div>
      {state === 'per-day' ? (
        <>
          <p className="font-semibold text-error dark:text-accent-300" role="alert">{t('perDay', { count: CONVERSATIONS_PER_DAY })}</p>
          <PartnerModeLink task={task} />
        </>
      ) : state !== 'idle' && state !== 'busy' ? <RequestProblem problem={state} /> : null}
    </Card>
  )
}

interface ConversationProps {
  account: number
  canTranscribe: boolean
  conversation: ConversationState
  createRecorder: () => AttemptRecorder
  onView: OnView
  reload: () => Promise<void>
  task: number
}

/** The conversation while it goes on, and its end. */
function Conversation({ account, canTranscribe, conversation, createRecorder, onView, reload, task }: ConversationProps) {
  const t = useTranslations('ExamConversation')
  const left = useCountdown(conversation.secondsLeft)
  const clockTime = useClockTime()
  const last = conversation.turns.at(-1)
  const isLearnersTurn = !conversation.ending && (!last || (last.speaker === 'partner' && last.state === 'done'))
  const [handIn, setHandIn] = useState<'busy' | 'idle' | 'not-ready' | Problem>('idle')
  // The learner's text lives here, not in the box: it stays when the box goes, while the partner answers (fix 1, 2).
  const [draft, setDraft] = useState('')
  const [unsent, setUnsent] = useState<null | Unsent>(null)
  const { recording } = conversation
  // A transcript that has just come takes the place of the text: the learner corrects it in the box.
  const heard = recording?.transcription === 'done' ? `${recording.id}:${recording.revision}` : null
  const [filledFrom, setFilledFrom] = useState<null | string>(null)
  if (heard && heard !== filledFrom) {
    setFilledFrom(heard)
    setDraft(recording?.text ?? '')
  }

  // The 6 minutes are over: the page ends it, once (fix 1, 5). A turn half typed stays to be read (fix 2, N3).
  const isOver = left === 0 && !conversation.ending
  const endedByClock = useRef(false)
  useEffect(() => {
    if (!isOver || endedByClock.current) return
    endedByClock.current = true
    void endConversation(account, task, conversation.id).then((next) => {
      if (draft.trim() !== '') setUnsent({ kind: 'closed', text: draft })
      onView(next)
    }, () => {})
  }, [account, conversation.id, draft, isOver, onView, task])

  async function getFeedback() {
    setHandIn('busy')
    try {
      const result = await handInConversation(account, task, conversation.id)
      setHandIn(result.kind === 'not-ready' ? 'not-ready' : 'idle')
      onView(result)
    } catch (error) {
      setHandIn(problemOf(error))
    }
  }

  return (
    <div className="space-y-5">
      <UnsavedGuard active={draft.trim() !== '' && !conversation.ending} what="message" />
      {left !== null && !conversation.ending ? (
        <p className="text-lg font-semibold tabular-nums text-foreground">{left > 0 ? t('timeLeft', { time: clockTime(left) }) : t('timeUp')}</p>
      ) : null}
      <TurnList account={account} conversation={conversation} onView={onView} task={task} />
      {unsent ? (
        <div className="space-y-2">
          <p className="font-semibold text-error dark:text-accent-300" role="alert">{t(`compose.problems.${unsent.kind}`)}</p>
          {unsent.kind === 'closed' ? <blockquote className="break-words border-l-4 border-border-strong pl-3 leading-7" lang="de">{unsent.text}</blockquote> : null}
        </div>
      ) : null}
      {isLearnersTurn ? (
        <TurnComposer
          account={account}
          canTranscribe={canTranscribe}
          conversation={conversation}
          createRecorder={createRecorder}
          heard={heard}
          key={conversation.turns.length}
          onSent={(result) => {
            setUnsent(result.kind === 'sent' ? null : { kind: result.kind, text: draft })
            if (result.kind === 'sent') setDraft('')
            onView(result)
          }}
          onText={setDraft}
          reload={reload}
          task={task}
          text={draft}
        />
      ) : null}
      {conversation.ending ? (
        <Card className="space-y-3 p-5">
          <PartHeading arrives>{t(`ended.${conversation.ending}`)}</PartHeading>
          <p className="leading-7">{t('handIn.note')}</p>
          <Button className="w-full" disabled={handIn === 'busy'} onClick={getFeedback} size="lg">{t('handIn.button')}</Button>
          {handIn === 'not-ready' ? <p className="font-semibold text-error dark:text-accent-300" role="alert">{t('handIn.notReady')}</p> : null}
          {handIn !== 'idle' && handIn !== 'busy' && handIn !== 'not-ready' ? <RequestProblem problem={handIn} /> : null}
        </Card>
      ) : conversation.turns.length > 0 ? (
        <ActionButton<{ view: ConversationView | null }> onAct={() => endConversation(account, task, conversation.id)} onView={onView} variant="secondary">{t('end')}</ActionButton>
      ) : null}
    </div>
  )
}

/** The seconds left, counted down in the page from what the server said: a device's clock may be wrong. */
function useCountdown(secondsLeft: null | number): null | number {
  const [left, setLeft] = useState(secondsLeft)
  const [known, setKnown] = useState(secondsLeft)
  if (known !== secondsLeft) {
    setKnown(secondsLeft)
    setLeft(secondsLeft)
  }
  useEffect(() => {
    if (secondsLeft === null) return
    const at = Date.now()
    const timer = setInterval(() => setLeft(Math.max(0, secondsLeft - Math.floor((Date.now() - at) / 1_000))), 1_000)
    return () => clearInterval(timer)
  }, [secondsLeft])
  return left
}

/** After the conversation: its grade, or why there is none, the better sentences, the conversation and useful phrases. */
function Afterwards({ account, conversation, createRecorder, offer, onAgain, onOffer, onView, reload, task }: Omit<ConversationProps, 'canTranscribe'> & {
  offer: PartnerOffer
  onAgain: () => void
  onOffer: (offer: PartnerOffer) => void
}) {
  const t = useTranslations('ExamConversation')
  const { feedback } = conversation
  const isFinal = conversation.failure === 'not-allowed' || conversation.failure === 'too-large'
  const reason = `gradeFailure.reasons.${conversation.failure}` as 'gradeFailure.reasons.failed'
  return (
    <div className="space-y-6">
      <PartHeading arrives={false}>{t('feedback.title')}</PartHeading>
      {isOnItsWay(conversation.state) ? (
        <Card className="space-y-2 p-5" role="status">
          <h2 className="font-display text-2xl font-semibold text-foreground">{t('grading.title')}</h2>
          <p className="leading-7">{t('grading.text')}</p>
        </Card>
      ) : conversation.state === 'failed' ? (
        <Card className="space-y-3 p-5">
          <h2 className="font-display text-2xl font-semibold text-foreground">{t('gradeFailure.title')}</h2>
          <p className="leading-7">{t(t.has(reason) ? reason : 'gradeFailure.reasons.failed')}</p>
          {conversation.failure === 'no-consent' && offer.kind === 'ask' ? (
            <ConsentQuestion
              account={account}
              namespace="ExamConversation"
              onAgreed={async () => {
                onOffer({ kind: 'agreed', provider: offer.provider })
                onView(await gradeConversationAgain(account, task, conversation.id))
              }}
              provider={offer.provider}
            />
          ) : isFinal || conversation.failure === 'no-consent' ? null : (
            <ActionButton<{ view: ConversationView | null }> onAct={() => gradeConversationAgain(account, task, conversation.id)} onView={onView} variant="secondary">{t('gradeFailure.again')}</ActionButton>
          )}
        </Card>
      ) : null}
      {feedback?.grade ? <SpokenGrade arrives grade={feedback.grade} /> : null}
      {feedback?.grade ? <SayItBetter again={feedback.again} answer={conversation.id} createRecorder={createRecorder} onSent={reload} /> : null}
      {feedback ? <ConversationFeedbackView conversation={conversation} feedback={feedback} /> : null}
      {conversation.state === 'done' || conversation.state === 'failed' ? (
        <Button className="w-full" onClick={onAgain} size="lg" variant="secondary">{t('practiseAgain')}</Button>
      ) : null}
    </div>
  )
}
