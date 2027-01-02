'use client'

import { X } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'
import { useCallback, useEffect, useId, useState, type ReactNode } from 'react'

import { useInPlayer, TaskTitle } from '@/components/player/task-player'
import { Button, buttonStyles, Card } from '@/components/ui'
import { SignInInNewTab } from '@/features/auth/sign-in-in-new-tab'
import { examParts } from '@/features/exam/parts'
import { Link } from '@/features/i18n/navigation'
import { SITE_TIME_ZONE } from '../days'
import { ActionButton } from './action-button'
import { Checklist } from './checklist'
import { EXAM_MINUTES } from './letter'
import { LetterEditor } from './letter-editor'
import type { PracticeContext } from './correction-practice'
import { ByHandOffer, HandwrittenLetter } from './handwriting/handwriting-panel'
import { Corrections, LetterGrade, TooShort } from './letter-grade'
import { NotHandedIn, ReadableLetter } from './letter-texts'
import { LetterWithoutGrade } from './letter-without-grade'
import type { GradeComparison } from './grade'
import { PartHeading } from './part-heading'
import { levelAreaPoints } from '@/features/exam/scoring'
import { ForAPerson, PersonPoints } from './person/for-a-person'
import { beginSecondVersion, beginWriting, readWriting, whyRefused } from './requests'
import type { SubmissionMode } from './states'
import { TaskSheet } from './task-sheet'
import { TopicIdea } from '../study/topic-idea'
import type { GradingOffer, LetterView, RefusedWhy, WritingView } from './types'
import { examPath } from '@/features/exams/paths'

const MAX_POINTS = levelAreaPoints.schreiben.max

/** How often the page asks for a grade that is on its way. */
const ASK_EVERY = 4_000

/** A letter task from the plan to the second version (#140). The server has the state; this page shows it. */
export function WritingScreen({ account, offer: firstOffer, view: firstView }: { account: number; offer: GradingOffer; view: WritingView }) {
  const t = useTranslations('ExamWriting')
  const inPlayer = useInPlayer()
  const [view, setView] = useState(firstView)
  const [offer, setOffer] = useState(firstOffer)
  /** Whether the page has gone on since it was opened: then what is new gets the focus. */
  const [arrives, setArrives] = useState(false)
  const [hasWaited, setHasWaited] = useState(false)
  const [startsAnew, setStartsAnew] = useState<null | number>(null)
  const { comparison, earlier, first, isRetired, model, second, secondsLeft, task } = view
  const latest = second ?? first
  const isWaiting = latest?.state === 'waiting' || latest?.state === 'running'
  const isDealtWith = latest?.state === 'done' || latest?.state === 'failed'
  const isTooShort = latest?.grade?.zero === 'too-short'
  if (isWaiting && !hasWaited) setHasWaited(true)

  const onView = useCallback((next: null | WritingView) => {
    if (!next) return
    setView(next)
    setArrives(true)
  }, [])
  // The browser or the router may bring back an old page. The editor reads its letter itself, as there may be unsaved text,
  // and so does whoever waits for a grade.
  const isRead = latest?.state === 'draft' || isWaiting
  useEffect(() => {
    if (isRead) return
    const read = async () => {
      const now = await readWriting(account, task.id).catch(() => null)
      // Not over what the learner has done meanwhile.
      if (now) setView((shown) => (shown === view ? now : shown))
    }
    const onShow = (event: PageTransitionEvent) => void (event.persisted && read())
    window.addEventListener('pageshow', onShow)
    if (view === firstView) void read()
    return () => window.removeEventListener('pageshow', onShow)
  }, [account, firstView, isRead, task.id, view])
  // A correction to practise changes what the page shows of it, and nothing comes into view.
  const setPracticeView = useCallback((next: null | WritingView) => void (next && setView(next)), [])
  const onAgreed = () => setOffer((current) => (current.kind === 'ask' ? { ...current, kind: 'agreed' } : current))
  const own = { account, arrives, offer, onAgreed, onView }

  return (
    <div className="space-y-5">
      {inPlayer ? null : (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold text-muted" lang="de">{examParts.schreiben.label}</p>
          <Link className={buttonStyles({ size: 'sm', variant: 'ghost' })} href={examPath('dtz-b1', 'practise')}>
            <X aria-hidden="true" size={16} />
            {t('toPractise')}
          </Link>
        </div>
      )}
      <TaskTitle className="font-display text-3xl font-semibold tracking-tight text-foreground">{t('chooseTitle')}</TaskTitle>
      {task.topicIdea ? <p><TopicIdea source={task.topicIdea} /></p> : null}
      <TaskSheet task={task} />
      {isRetired ? <p className="leading-7 text-muted">{t('retired')}</p> : null}
      {/* Always there, so that a screen reader says what comes into it. */}
      <p className="sr-only" role="status">
        {hasWaited && latest?.grade ? t('grade.arrived', { max: latest.grade.max, points: latest.grade.points }) : null}
      </p>

      {!latest ? <Beginning account={account} onView={onView} task={task.id} /> : null}

      {latest?.state === 'draft' && latest.handwriting ? (
        <HandwrittenLetter
          {...own}
          draft={{ ...latest, handwriting: latest.handwriting }}
          // Written on paper: the page has no clock.
          editor={(beside, arrives) => (
            <LetterEditor {...own} arrives={arrives} beside={beside} draft={latest} key={`${latest.id} ${latest.handwriting?.state}`} secondsLeft={null} task={task} />
          )}
          key={latest.id}
          task={task.id}
        />
      ) : latest?.state === 'draft' ? (
        <>
          {latest.version === 1 ? <ByHandOffer account={account} letter={latest.id} onView={onView} task={task.id} /> : null}
          <LetterEditor {...own} draft={latest} key={latest.id} secondsLeft={second ? null : secondsLeft} task={task}>
            {second && first ? (
              <FirstVersion first={first} practice={{ account, letter: first.id, onView: setPracticeView, practice: first.practice, task: task.id, topics: view.topics }} />
            ) : null}
          </LetterEditor>
        </>
      ) : null}

      {isWaiting ? <Waiting account={account} arrives={arrives} key={latest.id} onView={onView} task={task.id} /> : null}

      {comparison ? <Comparison comparison={comparison} /> : null}
      {latest?.grade && !isTooShort ? (
        <>
          <LetterGrade arrives={arrives} grade={latest.grade} key={latest.id} />
          <Corrections corrections={latest.grade.corrections} practice={{ account, letter: latest.id, onView: setPracticeView, practice: latest.practice, task: task.id, topics: view.topics }} />
        </>
      ) : null}
      {isTooShort ? (
        <>
          <TooShort arrives={arrives} key={latest?.id} />
          <Checklist />
        </>
      ) : null}
      {latest?.state === 'failed' ? (
        <LetterWithoutGrade {...own} failure={latest.failure ?? 'failed'} key={`${latest.id} ${latest.failure}`} letter={latest.id} task={task.id} />
      ) : null}

      {latest && isDealtWith ? <ForAPerson account={account} letter={latest} onView={setPracticeView} task={task} /> : null}

      <NotHandedIn account={account} arrives={arrives} view={view} />
      {latest && latest.state !== 'draft'
        ? [second, first].map(
            (letter) =>
              letter && (
                <WrittenText key={letter.id} letter={letter} version={letter === second ? 2 : 1}>
                  {/* The latest one has it above. */}
                  {letter !== latest && (letter.state === 'done' || letter.state === 'failed') ? (
                    <ForAPerson account={account} letter={letter} onView={setPracticeView} task={task} />
                  ) : null}
                </WrittenText>
              ),
          )
        : null}

      {first && !second && isDealtWith ? (
        <div className="space-y-2">
          <ActionButton onAct={() => beginSecondVersion(account, task.id)} onView={onView}>{t('second.start')}</ActionButton>
          {model ? null : <p className="text-center text-sm text-muted">{t('second.hint')}</p>}
        </div>
      ) : null}

      {model ? (
        <details className="rounded-2xl border border-border bg-surface px-5" key={latest?.id}>
          <summary className="cursor-pointer py-4 text-lg font-semibold text-brand-700 dark:text-brand-300">{t('model.show')}</summary>
          <div className="space-y-4 pb-5">
            <p className="whitespace-pre-line text-lg leading-8 text-foreground" lang="de">{model.text}</p>
            {model.explanation ? (
              <div>
                <h3 className="font-semibold text-foreground">{t('model.why')}</h3>
                <p className="leading-7" lang="en">{model.explanation.english}</p>
                <p className="leading-7 text-muted" lang="de">{model.explanation.german}</p>
              </div>
            ) : null}
          </div>
        </details>
      ) : null}

      {second && isDealtWith && !isRetired ? (
        startsAnew === second.id ? <Beginning account={account} onView={onView} task={task.id} /> : (
          <Button className="w-full" onClick={() => setStartsAnew(second.id)} size="lg" variant="secondary">{t('anew')}</Button>
        )
      ) : null}

      {earlier.length > 0 ? <Earlier account={account} letters={earlier} onView={setPracticeView} task={task.id} topics={view.topics} /> : null}
    </div>
  )
}

/** What helps with the second version: what to change first, and all the rest to look up. */
function FirstVersion({ first, practice }: { first: LetterView; practice: PracticeContext }) {
  const t = useTranslations('ExamWriting')
  const grade = first.grade?.zero === 'too-short' ? null : first.grade
  return (
    <>
      <p className="leading-7 text-muted">{t('write.introSecond')}</p>
      {grade ? grade.corrections.length > 0 && <Corrections corrections={grade.corrections} practice={practice} /> : <Checklist />}
      <Foldable title={t(grade ? 'second.firstAndGrade' : 'second.firstOnly')}>
        <ReadableLetter letter={first} />
        {grade ? <LetterGrade grade={grade} /> : null}
      </Foldable>
    </>
  )
}

/** The letters of earlier rounds. */
function Earlier({ account, letters, onView, task, topics }: { account: number; letters: LetterView[]; onView: (view: null | WritingView) => void; task: number; topics: WritingView['topics'] }) {
  const t = useTranslations('ExamWriting')
  const format = useFormatter()
  const titleId = useId()
  return (
    <section aria-labelledby={titleId} className="space-y-3">
      <h2 className="font-display text-2xl font-semibold text-foreground" id={titleId}>{t('earlier.title')}</h2>
      {letters.map((letter) => {
        const grade = letter.grade?.zero === 'too-short' ? null : letter.grade
        const about = { date: format.dateTime(new Date(letter.savedAt), { dateStyle: 'medium', timeZone: SITE_TIME_ZONE }), version: t(`version.${letter.version}`) }
        return (
          <Foldable
            key={letter.id}
            title={
              // A person's points count where they exist (review 1).
              letter.personPoints
                ? t('earlier.byPerson', { ...about, max: MAX_POINTS, points: letter.personPoints.points })
                : grade
                  ? t('earlier.graded', { ...about, max: grade.max, points: grade.points })
                  : t('earlier.ungraded', about)
            }
          >
            <ReadableLetter letter={letter} />
            {letter.personPoints ? <PersonPoints points={letter.personPoints} /> : null}
            {grade ? (
              <>
                <LetterGrade grade={grade} />
                <Corrections corrections={grade.corrections} practice={{ account, letter: letter.id, onView, practice: letter.practice, task, topics }} />
              </>
            ) : null}
          </Foldable>
        )
      })}
    </section>
  )
}

function Foldable({ children, title }: { children: ReactNode; title: string }) {
  return (
    <details className="rounded-2xl border border-border bg-surface px-5">
      <summary className="cursor-pointer py-4 font-semibold text-foreground">{title}</summary>
      <div className="space-y-4 pb-5">{children}</div>
    </details>
  )
}

function Beginning({ account, onView, task }: { account: number; onView: (view: null | WritingView) => void; task: number }) {
  const t = useTranslations('ExamWriting.start')
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {(['practice', 'exam'] as const satisfies readonly SubmissionMode[]).map((mode) => (
        <Card className="flex flex-col justify-between gap-3 p-4" key={mode}>
          <p className="leading-7 text-muted">{t(`${mode}Hint`, { minutes: EXAM_MINUTES })}</p>
          <ActionButton onAct={() => beginWriting(account, task, mode)} onView={onView} variant={mode === 'exam' ? 'secondary' : undefined}>{t(mode)}</ActionButton>
        </Card>
      ))}
    </div>
  )
}

/** Whether the latest letter of the view still waits for its grade. */
function isGrading(view: null | WritingView): boolean {
  const latest = view?.second ?? view?.first
  return latest?.state === 'waiting' || latest?.state === 'running'
}

function Waiting({ account, arrives, onView, task }: { account: number; arrives: boolean; onView: (view: null | WritingView) => void; task: number }) {
  const t = useTranslations('ExamWriting.waiting')
  const [problem, setProblem] = useState<'lost' | null | RefusedWhy>(null)

  useEffect(() => {
    let isHere = true
    let timer: ReturnType<typeof setTimeout>
    const ask = async () => {
      try {
        // A page nobody looks at asks when somebody does again.
        if (document.visibilityState === 'visible') {
          const view = await readWriting(account, task)
          if (!isHere) return
          setProblem(null)
          // Still on its way: the server sent the letters without what is practised of them (#147), so the page keeps its own.
          if (!isGrading(view)) onView(view)
        }
      } catch (error) {
        if (isHere) setProblem(whyRefused(error) ?? 'lost')
      }
      if (isHere) timer = setTimeout(ask, ASK_EVERY)
    }
    timer = setTimeout(ask, ASK_EVERY)
    return () => {
      isHere = false
      clearTimeout(timer)
    }
  }, [account, onView, task])

  return (
    <Card className="p-5">
      <PartHeading arrives={arrives}>{t('title')}</PartHeading>
      <p className="mt-2 text-lg leading-8">{t('text')}</p>
      <div className="mt-2 text-muted" role="status">
        {problem ? t(problem) : null}
      </div>
      {problem === 'signed-out' || problem === 'other-account' ? <SignInInNewTab /> : null}
    </Card>
  )
}

function Comparison({ comparison }: { comparison: GradeComparison }) {
  const t = useTranslations('ExamWriting')
  const titleId = useId()
  const { change, criteria } = comparison
  return (
    <Card aria-labelledby={titleId} className="p-5" role="region">
      <h2 className="font-display text-2xl font-semibold text-foreground" id={titleId}>{t('second.compareTitle')}</h2>
      <p className="mt-1 text-lg font-semibold">{t(change > 0 ? 'second.better' : change < 0 ? 'second.worse' : 'second.same', { points: Math.abs(change) })}</p>
      <dl className="mt-3 divide-y divide-border">
        {criteria.map(({ criterion, first, second }) => (
          <div className="flex flex-wrap justify-between gap-x-4 py-2" key={criterion}>
            <dt>{t(`grade.criteria.${criterion}`)}</dt>
            <dd className={first === second ? 'text-muted' : 'font-semibold text-foreground'}>{t('second.change', { first, second })}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}

function WrittenText({ children, letter, version }: { children?: ReactNode; letter: LetterView; version: 1 | 2 }) {
  const t = useTranslations('ExamWriting')
  return (
    <Foldable title={`${t('yourText')}: ${t(`version.${version}`)}`}>
      <ReadableLetter letter={letter} />
      {children}
    </Foldable>
  )
}
