'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'

import { useInPlayer, TaskTitle } from '@/components/player/task-player'
import { Button, Card } from '@/components/ui'
import { examParts } from '@/features/exam/parts'
import { Link } from '@/features/i18n/navigation'
import { CreditedImage } from '@/features/memory-hooks/credited-image'
import { BrowserRecorder } from '@/features/shadowing/browser-recorder'
import type { AttemptRecorder } from '@/features/shadowing/attempt-recorder'
import { useOwnPolicy } from '@/features/voice-samples/use-own-policy'
import { ActionButton } from '../../writing/action-button'
import { ConsentQuestion } from '../../writing/consent-question'
import { PartHeading } from '../../writing/part-heading'
import { problemOf, RequestProblem, type Problem } from '../../writing/request-problem'
import { LocalPractice, Practised, WithoutTranscript } from './local-practice'
import { PlainFeedback, SayItBetter, SpokenGrade } from './feedback'
import { SpokenRecorder } from './recorder'
import { beginPractice, gradeSpokenAgain, handInSpoken, readPractice, transcribeAgain } from './requests'
import { TranscriptEditor } from './transcript'
import type { AnswerView, GradingOffer, PracticeView, StepView } from './types'
import { examPath } from '@/features/exams/paths'

/** How often the page asks while something is on its way: a transcript or a grade. */
const ASK_EVERY_MS = 3000

const isOnItsWay = (state: null | string) => state === 'waiting' || state === 'running'

/** Whether the page waits for the server: then it asks again now and then. */
function waitsFor(answer: AnswerView | null): boolean {
  if (!answer) return false
  if (isOnItsWay(answer.state)) return true
  if (answer.steps.some(({ recording }) => recording && isOnItsWay(recording.transcription))) return true
  return answer.feedback?.again.some(({ transcription }) => isOnItsWay(transcription)) ?? false
}

/**
 * A task of *Sprechen* Teil 1 or 2 answered alone (#149): one question after the other, each answer recorded and written
 * down by our own speech service, the transcript corrected by the learner, then feedback, with AI a grade. In a mock exam
 * (`mock`, #151) each question is answered once, and the task is not practised again.
 */
export function SpeakingPractice({ account, createRecorder = () => new BrowserRecorder(), mock, offer: firstOffer, view: first }: {
  account: number
  createRecorder?: () => AttemptRecorder
  mock?: number
  offer: GradingOffer
  view: PracticeView
}) {
  useOwnPolicy()
  const inPlayer = useInPlayer()
  const t = useTranslations('ExamSpeakingPractice')
  const inMock = useTranslations('ExamMock.speaking')
  const [view, setView] = useState(first)
  const [offer, setOffer] = useState(firstOffer)
  const { answer, canTranscribe, task } = view
  const isWaiting = waitsFor(answer)

  const show = (next: null | PracticeView) => {
    if (next) setView(next)
  }
  const reload = async () => show(await readPractice(account, task.id, mock))

  // Nobody waits on a request: the page asks now and then while a transcript or grade is on its way.
  useEffect(() => {
    if (!isWaiting) return
    const timer = setInterval(() => void readPractice(account, task.id, mock).then(show, () => {}), ASK_EVERY_MS)
    return () => clearInterval(timer)
  }, [account, isWaiting, mock, task.id])
  const partner = mock ? examPath('dtz-b1', 'mock', mock, 'speaking') : examPath('dtz-b1', 'practise', 'speaking', task.id)

  return (
    <div className="space-y-6">
      <nav className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {inPlayer && !mock ? null : mock ? (
          <Link className="font-semibold text-brand-800 underline underline-offset-4 dark:text-brand-200" href={examPath('dtz-b1', 'mock', mock, 'speaking')}>{inMock('toSpeaking')}</Link>
        ) : (
          <Link className="font-semibold text-brand-800 underline underline-offset-4 dark:text-brand-200" href={examPath('dtz-b1', 'practise')}>{t('toPractise')}</Link>
        )}
        {canTranscribe && !mock ? <Link className="font-semibold text-brand-800 underline underline-offset-4 dark:text-brand-200" href={partner}>{t('withPartner')}</Link> : null}
      </nav>
      <header className="space-y-2">
        {inPlayer ? null : <p className="text-sm font-semibold text-muted" lang="de">{examParts[task.part].label}</p>}
        <TaskTitle className="font-display text-3xl font-semibold text-foreground" lang="de">{task.title}</TaskTitle>
        <p className="leading-7">{mock ? inMock('aloneIntro') : t('intro')}</p>
      </header>
      <TaskSheet task={task} />
      {!canTranscribe && !mock && (!answer || answer.state === 'draft') ? (
        <div className="space-y-5">
          <LocalPractice createRecorder={createRecorder} steps={task.steps} task={task.id} />
          <Link className="font-semibold text-brand-800 underline underline-offset-4 dark:text-brand-200" href={partner}>{t('withPartner')}</Link>
        </div>
      ) : !canTranscribe && (!answer || answer.state === 'draft') ? (
        <Card className="space-y-3 p-5">
          <p className="leading-7">{t('unavailable')}</p>
          <Link className="font-semibold text-brand-800 underline underline-offset-4 dark:text-brand-200" href={partner}>{mock ? inMock('link') : t('withPartner')}</Link>
        </Card>
      ) : !answer ? (
        <ActionButton onAct={() => beginPractice(account, task.id, mock)} onView={show}>{t('begin')}</ActionButton>
      ) : answer.state === 'draft' ? (
        <Steps account={account} answer={answer} createRecorder={createRecorder} mock={mock} model={task.steps.map(({ model }) => model)} offer={offer} onOffer={setOffer} onView={show} reload={reload} task={task.id} />
      ) : (
        <Feedback account={account} answer={answer} canBegin={canTranscribe && !mock} createRecorder={createRecorder} mock={mock} offer={offer} onOffer={setOffer} onView={show} reload={reload} task={task.id} />
      )}
    </div>
  )
}

function TaskSheet({ task }: { task: PracticeView['task'] }) {
  const t = useTranslations('ExamSpeakingPractice')
  if (task.photo) return <CreditedImage altLang="de" image={task.photo} />
  if (task.points.length === 0) return null
  return (
    <Card className="space-y-2 p-5">
      <h2 className="font-semibold text-foreground">{t('sheet')}</h2>
      <ul className="flex flex-wrap gap-2" lang="de">
        {task.points.map((point) => <li className="rounded-full border border-border-strong px-3 py-1" key={point}>{point}</li>)}
      </ul>
    </Card>
  )
}

interface PartProps {
  account: number
  answer: AnswerView
  createRecorder: () => AttemptRecorder
  /** The mock exam whose task it is (#151). */
  mock?: number
  offer: GradingOffer
  onOffer: (offer: GradingOffer) => void
  onView: (view: null | PracticeView) => void
  reload: () => Promise<void>
  task: number
}

/** The questions reached so far; the next one only once the learner goes on. */
function Steps({ account, answer, createRecorder, mock, model, offer, onOffer, onView, reload, task }: PartProps & { model: string[][] }) {
  const t = useTranslations('ExamSpeakingPractice')
  const [wentOn, setWentOn] = useState(0)
  const [declined, setDeclined] = useState(false)
  const [handIn, setHandIn] = useState<'busy' | 'idle' | 'not-ready' | Problem>('idle')
  const shown = answer.steps.filter(({ index, recording }) => index === 0 || recording || index <= wentOn)
  const last = shown.at(-1)
  const canGoOn = last?.recording && last.index + 1 < answer.stepCount
  const isComplete = answer.steps.length === answer.stepCount && answer.steps.every(({ recording }) => recording?.confirmed)

  async function goOn() {
    if (!last) return
    setWentOn(last.index + 1)
    if (!answer.steps.some(({ index }) => index === last.index + 1)) await reload()
  }

  async function getFeedback() {
    setHandIn('busy')
    try {
      const result = await handInSpoken(account, task, answer.id, mock)
      setHandIn(result.kind === 'not-ready' ? 'not-ready' : 'idle')
      onView(result.view)
    } catch (error) {
      setHandIn(problemOf(error))
    }
  }

  return (
    <div className="space-y-5">
      <ol className="space-y-5">
        {shown.map((step) => (
          <li key={step.index}>
            <StepCard account={account} answer={answer} createRecorder={createRecorder} mock={mock} model={model[step.index] ?? []} onView={onView} reload={reload} step={step} task={task} />
          </li>
        ))}
      </ol>
      {canGoOn ? <Button className="w-full" onClick={goOn} size="lg" variant="secondary">{t('next')}</Button> : null}
      {isComplete ? (
        <Card className="space-y-3 p-5">
          {offer.kind === 'ask' && !declined ? (
            <ConsentQuestion
              account={account}
              namespace="ExamSpeakingPractice"
              onAgreed={() => onOffer({ kind: 'agreed', provider: offer.provider })}
              onDecline={() => setDeclined(true)}
              provider={offer.provider}
            />
          ) : (
            <>
              <p className="leading-7">{t('handIn.note')}</p>
              <Button className="w-full" disabled={handIn === 'busy'} onClick={getFeedback} size="lg">{t('handIn.button')}</Button>
            </>
          )}
          {handIn === 'not-ready' ? <p className="font-semibold text-error dark:text-accent-300" role="alert">{t('handIn.notReady')}</p> : null}
          {handIn !== 'idle' && handIn !== 'busy' && handIn !== 'not-ready' ? <RequestProblem problem={handIn} /> : null}
        </Card>
      ) : null}
    </div>
  )
}

function StepCard({ account, answer, createRecorder, mock, model, onView, reload, step, task }: Omit<PartProps, 'offer' | 'onOffer'> & { model: string[]; step: StepView }) {
  const t = useTranslations('ExamSpeakingPractice')
  const stages = useTranslations('ExamSpeaking.stages')
  const [isChanging, setIsChanging] = useState(false)
  // Whether this visit made a recording: then a failed transcript still counts the task by itself (#170).
  const [recordedHere, setRecordedHere] = useState(false)
  const { recording } = step
  return (
    <Card className="space-y-3 p-5">
      <p className="text-sm font-semibold text-muted">{t('step', { number: step.index + 1, total: answer.stepCount })}</p>
      <p className="text-sm leading-6 text-muted">{stages(step.stage)}</p>
      <PartHeading arrives={step.index > 0 && !recording} lang="de">{step.question}</PartHeading>
      {/* In a mock exam a question is answered once. */}
      {!recording || (!recording.confirmed && !mock) ? (
        <SpokenRecorder
          answer={answer.id}
          createRecorder={createRecorder}
          index={step.index}
          kind="step"
          onSent={() => {
            setRecordedHere(true)
            return reload()
          }}
          startLabel={recording ? t('record.again') : t('record.start')}
        />
      ) : null}
      {recording && !recording.confirmed ? <p className="text-sm leading-6 text-muted">{t('record.kept')}</p> : null}
      {!recording ? null : isOnItsWay(recording.transcription) ? (
        <p className="leading-7 text-muted">{t('transcript.waiting')}</p>
      ) : recording.transcription === 'failed' ? (
        <div className="space-y-2">
          <p className="font-semibold text-error dark:text-accent-300">{t('transcript.failed')}</p>
          <ActionButton onAct={() => transcribeAgain(account, task, recording.id, mock)} onView={onView} variant="secondary">{t('transcript.tryAgain')}</ActionButton>
          {/* Without a transcript the learner can still listen and compare, and the task counts as practised (#170). */}
          {mock || !recording.hasSound ? null : (
            <>
              <WithoutTranscript model={model} recording={recording.id} />
              <Practised auto={recordedHere} task={task} />
            </>
          )}
        </div>
      ) : recording.confirmed && !isChanging ? (
        <div className="space-y-2">
          <p className="text-sm text-muted">{t('transcript.confirmed')}</p>
          <p className="break-words text-lg leading-7 text-foreground" lang="de">{recording.text}</p>
          <Button onClick={() => setIsChanging(true)} variant="secondary">{t('transcript.change')}</Button>
        </div>
      ) : (
        <TranscriptEditor
          account={account}
          key={`${recording.id}-${recording.confirmed}`}
          onSaved={async () => {
            setIsChanging(false)
            await reload()
          }}
          recording={recording}
        />
      )}
    </Card>
  )
}

function Feedback({ account, answer, canBegin, createRecorder, mock, offer, onOffer, onView, reload, task }: PartProps & { canBegin: boolean }) {
  const t = useTranslations('ExamSpeakingPractice')
  const inMock = useTranslations('ExamMock.speaking')
  const { feedback } = answer
  // Every reason but these can be asked again.
  const isFinal = answer.failure === 'not-allowed' || answer.failure === 'too-large'
  return (
    <div className="space-y-6">
      <PartHeading arrives={false}>{t('feedback.title')}</PartHeading>
      {isOnItsWay(answer.state) ? (
        <Card className="space-y-2 p-5" role="status">
          <h2 className="font-display text-2xl font-semibold text-foreground">{t('waiting.title')}</h2>
          <p className="leading-7">{t('waiting.text')}</p>
        </Card>
      ) : answer.state === 'failed' ? (
        <Card className="space-y-3 p-5">
          <h2 className="font-display text-2xl font-semibold text-foreground">{t('failure.title')}</h2>
          <p className="leading-7">{t(t.has(`failure.reasons.${answer.failure}` as 'failure.reasons.failed') ? (`failure.reasons.${answer.failure}` as 'failure.reasons.failed') : 'failure.reasons.failed')}</p>
          {answer.failure === 'no-consent' && offer.kind === 'ask' ? (
            <ConsentQuestion
              account={account}
              namespace="ExamSpeakingPractice"
              onAgreed={async () => {
                onOffer({ kind: 'agreed', provider: offer.provider })
                onView(await gradeSpokenAgain(account, task, answer.id, mock))
              }}
              provider={offer.provider}
            />
          ) : isFinal || answer.failure === 'no-consent' ? null : (
            <ActionButton onAct={() => gradeSpokenAgain(account, task, answer.id, mock)} onView={onView} variant="secondary">{t('failure.again')}</ActionButton>
          )}
        </Card>
      ) : null}
      {feedback?.grade ? <SpokenGrade arrives grade={feedback.grade} /> : null}
      {feedback?.grade ? <SayItBetter again={feedback.again} answer={answer.id} createRecorder={createRecorder} onSent={reload} /> : null}
      {feedback ? <PlainFeedback feedback={feedback} /> : null}
      {canBegin && (answer.state === 'done' || answer.state === 'failed') ? (
        <ActionButton onAct={() => beginPractice(account, task)} onView={onView} variant="secondary">{t('practiseAgain')}</ActionButton>
      ) : null}
      {mock ? (
        <Link className="block font-semibold text-brand-800 underline underline-offset-4 dark:text-brand-200" href={examPath('dtz-b1', 'mock', mock, 'speaking')}>{inMock('toSpeaking')}</Link>
      ) : null}
    </div>
  )
}
