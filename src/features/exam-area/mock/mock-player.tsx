'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useState } from 'react'

import { Badge, buttonClass } from '@/components/ds'
import { LeaveDialog } from '@/components/player/leave-dialog'
import { PlayerFrame } from '@/components/player/player-frame'
import { SplitPanes, type Pane } from '@/components/player/split-panes'
import { PlayerTimer } from '@/components/player/timer'
import { examParts } from '@/features/exam/parts'
import { useRouter } from '@/features/i18n/navigation'
import { askServer } from '../item-tasks/ask-server'
import { clockOf } from '../item-tasks/clock'
import { GapField, type MatchTargets } from '../item-tasks/item-fields'
import { letterOf } from '../item-tasks/rules'
import type { AttemptReply } from '../item-tasks/types'
import { useAttempt } from '../item-tasks/use-attempt'
import type { SheetLook } from '../sheets/looks'
import { ExamControls, ExamRoom } from '../listening/recording-controls'
import { useOwnAudioPolicy } from '../listening/use-own-audio-policy'
import { AnswerBar, AttemptSaveState } from '../player/answer-bar'
import { Question } from '../player/question'
import { ReadingTexts } from '../reading/reading-text'
import { useArrival } from '../speaking/use-arrival'
import { LetterEditor } from '../writing/letter-editor'
import { mockConnection } from '../writing/requests'
import type { GradingOffer } from '../writing/types'
import { useLeaveGuard } from './leave-guard'
import { useTimeTelling } from './mock-clock'
import { ForgetHoeren, forgetPlayed, useRecordings, useSchreiben, type Hoeren, type ItemSection, type Schreiben } from './mock-screen'
import { sectionNames } from './names'
import { mockSections, type MockSection } from './rules'
import type { MockSectionView, MockTask } from './types'
import { WithAnswerSheet } from './with-answer-sheet'
import { examPath } from '@/features/exams/paths'

const WAY_OUT = examPath('dtz-b1')

/** The same open section as `MockScreen`, in the player of the new design (#177). */
export function MockPlayer({ look, offer, view }: { look: SheetLook; offer: GradingOffer; view: MockSectionView }) {
  useOwnAudioPolicy()
  return (
    <>
      {view.section === 'hoeren' ? null : <ForgetHoeren mock={view.id} />}
      {view.section === 'schreiben' ? <SchreibenSection key={view.id} offer={offer} view={view} /> : <ItemsSection key={`${view.id}-${view.section}`} look={look} view={view} />}
    </>
  )
}

/** The section's clock in the bar, which a screen reader hears when asked and near the end. */
function SectionClock({ left, section, shown = true }: { left: number; section: MockSection; shown?: boolean }) {
  const t = useTranslations('ExamMock')
  const { askTime, said } = useTimeTelling(left)
  const clock = <PlayerTimer askLabel={t('askTime')} label={t('timeLeftIn', { section: sectionNames[section] })} onAsk={askTime} said={said} time={clockOf(left)} />
  // Where the page shows the time already, only the question and its answer stay.
  return shown ? clock : <span className="ds-pl-no-time">{clock}</span>
}

/** The parts of the written exam, the open one marked, and what one does in it. */
function Steps({ section }: { section: MockSection }) {
  const t = useTranslations('ExamMock')
  return (
    <div className="ds-pl-instructions">
      <ol aria-label={t('stepsLabel')} className="ds-pl-steps" lang="de">
        {mockSections.map((each) => <li aria-current={each === section ? 'step' : undefined} key={each}>{sectionNames[each]}</li>)}
      </ol>
      <p>{t(`sectionIntro.${section}`)}</p>
    </div>
  )
}

/** Hören or Lesen: every item of the section, answered in any order until it ends. */
function ItemsSection({ look, view }: { look: SheetLook; view: ItemSection }) {
  const t = useTranslations('ExamItems')
  const locale = useLocale()
  const router = useRouter()
  const heading = useArrival<HTMLHeadingElement>()
  const { answer, answers, end, ending, isTimeUp, left, mayBeLate, sending } = useAttempt<null>({
    ask: (changes, isEnd, signal) =>
      askServer<AttemptReply<null>>(
        `/${locale}${examPath('dtz-b1', 'mock', view.id, 'answers')}`,
        { body: JSON.stringify({ answers: changes, end: isEnd, section: view.section }), headers: { 'Content-Type': 'application/json' }, method: 'POST' },
        signal,
      ),
    kept: view,
    msLeft: view.msLeft,
    onResult: () => {
      if (view.section === 'hoeren') forgetPlayed(view.id)
      router.refresh()
    },
    onTimed: () => {},
  })
  const isLocked = isTimeUp || ending === 'running'
  const [isWaiting, setIsWaiting] = useState(false)
  const listening = useTranslations('ExamListening')
  const items = view.tasks.flatMap(({ items: each }) => each)
  const field = (number: number) => ({ answer: answers[number] ?? null, disabled: isLocked, onAnswer: (given: null | string) => answer(number, given) })
  const answered = items.filter(({ number }) => answers[number]).length
  const total = items.length

  return (
    <PlayerFrame
      answerBar={<AnswerBar answered={answered} ending={ending} isBarTelling isTimeUp={isTimeUp} mayBeLate={mayBeLate} mode="exam" notice={isWaiting ? listening('pressPlay') : null} onEnd={end} sending={sending} total={total} />}
      area={view.section}
      onLeave={WAY_OUT}
      progress={{ done: answered, label: t('answered', { answered, total }), total }}
      timer={
        <>
          <AttemptSaveState isTimeUp={isTimeUp} sending={sending} />
          <SectionClock left={left ?? view.msLeft} section={view.section} />
        </>
      }
      title={sectionNames[view.section]}
      titleRef={heading}
    >
      <div className="ds-pl-column ds-pl-column-wide">
        <p className="ds-t-meta" lang="de">{view.form.title}</p>
        <Steps section={view.section} />
        {view.section === 'hoeren' ? <Recordings onRefused={setIsWaiting} view={view} /> : null}
        <WithAnswerSheet answers={answers} disabled={isLocked} look={look} onAnswer={answer} tasks={view.tasks}>
          {view.tasks.map((task) => <Task field={field} key={task.id} task={task} />)}
        </WithAnswerSheet>
      </div>
    </PlayerFrame>
  )
}

type Field = (number: number) => { answer: null | string; disabled: boolean; onAnswer: (given: null | string) => void }

function Task({ field, task }: { field: Field; task: MockTask }) {
  const listening = useTranslations('ExamListening')
  const reading = useTranslations('ExamReading')
  const [pane, setPane] = useState<Pane>('source')
  const isListening = task.part.startsWith('hoeren')
  const targets: MatchTargets | undefined =
    task.part === 'hoeren-4'
      ? { labels: task.statements }
      : task.part === 'lesen-2'
        ? { labels: task.texts.map(({ heading, pieces }) => heading ?? pieces.map(({ text }) => text).join('').slice(0, 30)), none: reading('noAdFits') }
        : undefined
  const hasGaps = task.part === 'lesen-5'
  const titleId = `task-${task.id}`
  const questions = task.items.map((item) => <Question item={item} key={item.number} targets={targets} {...field(item.number)} />)
  const texts =
    task.texts.length > 0 ? (
      <section className="ds-pl-text ds-t-reading">
        <ReadingTexts
          gap={
            hasGaps
              ? (number) => {
                  const item = task.items.find(({ index }) => index === number - 1)
                  return item ? <GapField item={item} {...field(item.number)} /> : <span>{`(${number}) …`}</span>
                }
              : undefined
          }
          lettered={task.part === 'lesen-2'}
          texts={task.texts}
        />
      </section>
    ) : null

  return (
    <section aria-labelledby={titleId} className="ds-pl-task">
      <h2 className="ds-t-title2" id={titleId} lang="de">{examParts[task.part].label}</h2>
      <p>{isListening ? listening(`instructions.${task.part as 'hoeren-1'}`) : reading(`instructions.${task.part as 'lesen-1'}`)}</p>
      {task.situation ? <p lang="de"><strong>{task.situation}</strong></p> : null}
      {task.part === 'hoeren-4' ? (
        <ul aria-label={listening('statements')} className="ds-pl-statements" lang="de">
          {task.statements.map((statement, index) => (
            <li key={index}>
              <strong>{letterOf(index)}</strong> {statement}
              {task.example?.statement === letterOf(index) ? <Badge className="ds-pl-example">{listening('example')}</Badge> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {hasGaps ? texts : texts === null ? questions : (
        <SplitPanes onPane={setPane} pane={pane} source={texts} sourceName={reading(task.part === 'lesen-2' ? 'ads' : 'text')}>
          {questions}
        </SplitPanes>
      )}
    </section>
  )
}

/** The recordings of Hören, with the question before leaving while one plays. */
function Recordings({ onRefused, view }: { onRefused: (waiting: boolean) => void; view: Hoeren }) {
  const t = useTranslations('ExamMock')
  const { away, current, ended, index, play, readingLeft, step, url } = useRecordings(view)
  const playing = current && step === 'playing' ? { number: index + 1, total: view.run.length } : null
  const { dialog, leave, onClose, stay } = useLeaveGuard(playing !== null)

  return (
    <section aria-label={t('recordings')} className="ds-pl-rec">
      {away === null ? null : <p className="ds-pl-alert" role="status">{t('playedAway', { number: away, total: view.run.length })}</p>}
      <p className="ds-t-title2">{t('recordingOf', { number: Math.min(index + 1, view.run.length), total: view.run.length })}</p>
      <LeaveDialog
        leaveLabel={t('leave')}
        onClose={onClose}
        onLeave={leave}
        ref={dialog}
        stayLabel={t('stay')}
        stayRef={stay}
        text={playing ? t('leaveText', playing) : undefined}
        title={t('leaveTitle')}
      />
      {current && step ? (
        <ExamControls key={current.task} onEnded={ended} onPlay={() => play(current.task)} onRefused={onRefused} phase={step} readingLeft={readingLeft} url={url} />
      ) : (
        <ExamRoom><p role="status">{t('allPlayed')}</p></ExamRoom>
      )}
    </section>
  )
}

/** Schreiben: task A or B, then the letter, kept as it is written. */
function SchreibenSection({ offer, view }: { offer: GradingOffer; view: Schreiben }) {
  const t = useTranslations('ExamMock')
  const router = useRouter()
  const heading = useArrival<HTMLHeadingElement>()
  const { choose, choosing, failed, left } = useSchreiben(view)
  const task = view.letter ? (view.tasks.find(({ id }) => id === view.letterTask) ?? view.tasks[0]) : null

  return (
    <PlayerFrame area="schreiben" onLeave={WAY_OUT} timer={<SectionClock left={left} section="schreiben" shown={!view.letter} />} title={sectionNames.schreiben} titleRef={heading}>
      <div className="ds-pl-column">
        <p className="ds-t-meta" lang="de">{view.form.title}</p>
        <Steps section="schreiben" />
        {task && view.letter ? (
          <>
            <div className="ds-pl-text">
              <p lang="de"><strong>{task.situation}</strong></p>
              <ul className="ds-pl-points" lang="de">{task.points.map((point) => <li key={point}>{point}</li>)}</ul>
            </div>
            <LetterEditor
              account={view.account}
              arrives
              connection={mockConnection(view.account, view.id, task.id)}
              draft={view.letter}
              offer={offer}
              onAgreed={() => {}}
              onView={() => router.refresh()}
              secondsLeft={Math.floor(view.msLeft / 1000)}
              task={task}
            />
          </>
        ) : (
          <>
            <p><strong>{t('chooseHint')}</strong></p>
            {view.tasks.map((each, index) => (
              <section aria-labelledby={`letter-${each.id}`} className="ds-pl-text" key={each.id}>
                <h2 className="ds-t-title2" id={`letter-${each.id}`}>{t(index === 0 ? 'taskA' : 'taskB')}</h2>
                <p lang="de">{each.situation}</p>
                <ul className="ds-pl-points" lang="de">{each.points.map((point) => <li key={point}>{point}</li>)}</ul>
                <button className={buttonClass({ block: true, size: 'lg' })} disabled={choosing !== null} onClick={() => void choose(each.id)} type="button">
                  {t(index === 0 ? 'writeA' : 'writeB')}
                </button>
              </section>
            ))}
            {view.tasks.length === 0 ? <p>{t('noSchreiben')}</p> : null}
            {failed ? <p className="ds-pl-alert" role="alert">{t('chooseFailed')}</p> : null}
          </>
        )}
      </div>
    </PlayerFrame>
  )
}
