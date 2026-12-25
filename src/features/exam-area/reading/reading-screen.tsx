'use client'

import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'

import { Button, buttonStyles } from '@/components/ui'
import { examParts } from '@/features/exam/parts'
import { Link, useRouter } from '@/features/i18n/navigation'
import { cn } from '@/lib/cn'
import { AttemptClock, EndAttempt } from '../item-tasks/attempt-controls'
import { CheckedItemCard } from '../item-tasks/checked-item'
import { GapField, ItemField, type MatchTargets } from '../item-tasks/item-fields'
import { askServer } from '../item-tasks/ask-server'
import { letterOf, notCounted, type Changes, type GivenAnswers } from '../item-tasks/rules'
import type { AttemptReply } from '../item-tasks/types'
import { useAttempt } from '../item-tasks/use-attempt'
import { passageOf, ReadingTexts } from './reading-text'
import type { ReadingAttemptView, ReadingResult } from './types'
import { WordPanel } from './word-panel'
import { examPath } from '@/features/exams/paths'

type Open = Extract<ReadingAttemptView, { kind: 'open' }>
type Finished = Extract<ReadingAttemptView, { kind: 'finished' }>

/**
 * An attempt at a reading task (#139): first to answer, then with what was right and why. The result comes as the answer to
 * handing in, so the page stays, with what it knows of answers that did not arrive.
 */
export function ReadingScreen(page: ReadingResult) {
  const t = useTranslations('ExamReading')
  const [ended, setEnded] = useState<{ late: GivenAnswers; result: ReadingResult } | null>(null)
  const [sawItOpen] = useState(page.attempt.kind === 'open')
  const { attempt, nextTaskId } = ended?.result ?? page

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground" lang="de">{examParts[attempt.part].label}</h1>
        <Link className={buttonStyles({ size: 'md', variant: 'ghost' })} href={examPath('dtz-b1', 'practise')}>
          <X aria-hidden="true" size={16} />
          {t('leave')}
        </Link>
      </div>
      {attempt.kind === 'open' ? (
        <OpenAttempt attempt={attempt} onResult={(result, unconfirmed) => setEnded({ late: notCounted(unconfirmed, result.attempt), result })} />
      ) : (
        <FinishedAttempt attempt={attempt} hasJustEnded={sawItOpen} late={ended?.late ?? {}} nextTaskId={nextTaskId} />
      )}
    </div>
  )
}

/** The ads to choose from, by their headings. */
function useTargets({ part, texts }: ReadingAttemptView): MatchTargets | undefined {
  const t = useTranslations('ExamReading')
  if (part !== 'lesen-2') return undefined
  return { labels: texts.map(({ heading, pieces }) => heading ?? pieces.map(({ text }) => text).join('').slice(0, 30)), none: t('noAdFits') }
}

function OpenAttempt({ attempt, onResult }: { attempt: Open; onResult: (result: ReadingResult, unconfirmed: Changes) => void }) {
  const t = useTranslations('ExamReading')
  const locale = useLocale()
  const router = useRouter()
  const targets = useTargets(attempt)
  const { answer, answers, end, ending, isTimeUp, left, mayBeLate, sending } = useAttempt<ReadingResult>({
    ask: (changes, end, signal) =>
      askServer<AttemptReply<ReadingResult>>(
        `/${locale}${examPath('dtz-b1', 'practise', 'reading', 'attempt', attempt.id, 'answers')}`,
        { body: JSON.stringify({ answers: changes, end }), headers: { 'Content-Type': 'application/json' }, method: 'POST' },
        signal,
      ),
    kept: attempt,
    msLeft: attempt.msLeft,
    onResult,
    onTimed: () => router.refresh(),
  })
  const isLocked = isTimeUp || ending === 'running'
  const field = (index: number) => ({ answer: answers[index] ?? null, disabled: isLocked, onAnswer: (given: null | string) => answer(index, given) })
  const hasGaps = attempt.part === 'lesen-5'

  return (
    <>
      <div className="space-y-2 leading-7">
        <p className="text-muted">{t(attempt.part === 'lesen-2' && !attempt.isWhole ? 'instructions.lesen-2-again' : `instructions.${attempt.part}`)}</p>
        {attempt.situation ? <p className="font-semibold text-foreground" lang="de">{attempt.situation}</p> : null}
      </div>
      <TextBesideItems
        attempt={attempt}
        clock={left === null ? null : <AttemptClock left={left} />}
        gap={
          hasGaps
            ? (number) => {
                const item = attempt.items.find((asked) => asked.number === number)
                return item ? <GapField item={item} {...field(item.index)} /> : <span>{`(${number}) …`}</span>
              }
            : undefined
        }
      >
        {hasGaps ? null : attempt.items.map((item) => <ItemField item={item} key={item.index} targets={targets} {...field(item.index)} />)}
        <EndAttempt
          answered={attempt.items.filter(({ index }) => answers[index]).length}
          ending={ending}
          isTimeUp={isTimeUp}
          mayBeLate={mayBeLate}
          mode={attempt.mode}
          onEnd={end}
          sending={sending}
          total={attempt.items.length}
        />
      </TextBesideItems>
    </>
  )
}

function FinishedAttempt({ attempt, hasJustEnded, late, nextTaskId }: { attempt: Finished; hasJustEnded: boolean; late: GivenAnswers; nextTaskId: null | number }) {
  const t = useTranslations('ExamReading')
  const items = useTranslations('ExamItems')
  const targets = useTargets(attempt)
  const result = useRef<HTMLHeadingElement>(null)
  const checked = attempt.items.map((item) => ({ checked: attempt.checked[item.index], item }))

  useEffect(() => {
    if (hasJustEnded) result.current?.focus()
  }, [hasJustEnded])

  const proven = new Set(attempt.texts.flatMap(({ pieces }) => pieces.flatMap(({ proves }) => proves ?? [])))
  function showPassage(number: number) {
    const passage = passageOf(number)
    passage?.focus({ preventScroll: true })
    passage?.scrollIntoView({ block: 'nearest' })
  }

  return (
    <>
      <div className="space-y-1">
        <h2 className="scroll-mt-4 font-display text-3xl font-semibold tracking-tight text-foreground focus:outline-none" ref={result} tabIndex={-1}>
          {items('result', { right: checked.filter(({ checked: { isRight } }) => isRight).length, total: checked.length })}
        </h2>
        {attempt.timeUp ? <p>{items('timeUp')}</p> : null}
        {Object.keys(late).length > 0 ? <p className="font-semibold text-error dark:text-accent-300">{items(attempt.timeUp ? 'notCounted' : 'notCountedUntimed', { count: Object.keys(late).length })}</p> : null}
        {checked.some(({ checked: { isRight } }) => !isRight) ? <p>{t('comesBack')}</p> : null}
        {attempt.repetition ? <p className="text-muted">{t('repetition')}</p> : null}
      </div>
      <TextBesideItems
        attempt={attempt}
        gap={
          attempt.part === 'lesen-5'
            ? (number) => {
                const found = checked.find(({ item }) => item.number === number)
                return found ? <strong className="font-semibold">({number}) {rightWord(found)}</strong> : <span>{`(${number}) …`}</span>
              }
            : undefined
        }
      >
        {checked.map(({ checked: each, item }) => (
          <CheckedItemCard checked={each} item={item} key={item.index} late={late[item.index]} onShowInText={proven.has(item.number) ? () => showPassage(item.number) : undefined} targets={targets} />
        ))}
        <div className="grid gap-2">
          {nextTaskId === null ? null : <Link className={buttonStyles({ size: 'lg' })} href={examPath('dtz-b1', 'practise', 'reading', nextTaskId)}>{t('nextTask')}</Link>}
          <Link className={buttonStyles({ size: 'lg', variant: 'secondary' })} href={examPath('dtz-b1', 'practise')}>{t('toPractise')}</Link>
        </div>
      </TextBesideItems>
    </>
  )
}

const rightWord = ({ checked, item }: { checked: Finished['checked'][string]; item: Finished['items'][number] }) =>
  item.options.find((_, index) => letterOf(index) === checked.right)

/** With the question above it, as far as there is room. */
const BELOW_TEXT =
  'max-lg:[&_input]:scroll-mt-[min(var(--text-height)+5.75rem,100dvh-8.5rem)] max-lg:[&_select]:scroll-mt-[min(var(--text-height)+5.75rem,100dvh-8.5rem)]'

/**
 * The text stays in sight while one goes through the items: on a phone in a window of its own above them, on a wide
 * screen beside them. A letter with gaps has its items inside and stands as it is, under the clock.
 */
function TextBesideItems({ attempt, children, clock, gap }: { attempt: ReadingAttemptView; children: ReactNode; clock?: ReactNode; gap?: (number: number) => ReactNode }) {
  const t = useTranslations('ExamReading')
  const [isLarge, setIsLarge] = useState(false)
  const [tapped, setTapped] = useState<{ element: HTMLElement; slug: string } | null>(null)
  const hasWords = attempt.texts.some(({ pieces }) => pieces.some(({ word }) => word))
  const name = t(attempt.part === 'lesen-2' ? 'ads' : 'text')
  const pane = useRef<HTMLDivElement>(null)
  const [paneHeight, setPaneHeight] = useState(0)

  useEffect(() => {
    if (!pane.current) return
    const observer = new ResizeObserver(([entry]) => setPaneHeight(Math.round(entry.borderBoxSize[0].blockSize)))
    observer.observe(pane.current)
    return () => observer.disconnect()
  }, [])

  const hint = hasWords ? (
    <p className="text-sm text-muted">
      {t('wordsHint')}
      <span className="sr-only"> {t('wordsHintKeyboard')}</span>
    </p>
  ) : null
  const texts = (
    <ReadingTexts gap={gap} lettered={attempt.part === 'lesen-2'} onWord={hasWords ? (slug, element) => setTapped({ element, slug }) : undefined} texts={attempt.texts} />
  )
  const panel = tapped ? (
    <WordPanel
      key={tapped.slug}
      onClose={() => {
        tapped.element.focus()
        setTapped(null)
      }}
      slug={tapped.slug}
    />
  ) : null

  if (gap) {
    return (
      <div className="space-y-4">
        {clock ? <div className="sticky top-[env(safe-area-inset-top,0px)] z-20 flex justify-end bg-background py-2">{clock}</div> : null}
        {hint}
        <section aria-label={name} className="rounded-2xl border border-border bg-surface-raised p-4">{texts}</section>
        {children}
        {panel}
      </div>
    )
  }
  return (
    <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-6" style={{ '--text-height': `${paneHeight}px` } as CSSProperties}>
      {hint ? <div className="lg:col-span-2">{hint}</div> : null}
      <div className="sticky top-[env(safe-area-inset-top,0px)] z-20 -mx-1 bg-background px-1 pb-3 pt-2" ref={pane}>
        <div className="mb-1 flex min-h-11 items-center justify-between gap-3">
          {clock ?? <span className="font-semibold text-foreground">{name}</span>}
          <Button aria-expanded={isLarge} className="lg:hidden" onClick={() => setIsLarge(!isLarge)} variant="ghost">
            {isLarge ? <ChevronUp aria-hidden="true" size={18} /> : <ChevronDown aria-hidden="true" size={18} />}
            {t(isLarge ? 'smaller' : 'larger')}
          </Button>
        </div>
        <section
          aria-label={name}
          className={cn(
            'overflow-y-auto rounded-2xl border border-border-strong bg-surface-raised p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus lg:max-h-[calc(100dvh-6rem)]',
            // Below the larger one there is still room for one item, above the navigation.
            isLarge ? 'max-h-[min(70dvh,100dvh-17rem)]' : 'max-h-[38dvh]',
          )}
          // A keyboard scrolls what has the focus.
          tabIndex={0}
        >
          {texts}
        </section>
      </div>
      {/* What gets the focus comes to a stop below the text, however large that is, and above the navigation. */}
      <div className={cn('space-y-3 lg:pt-2 [&_input]:scroll-mb-[4.5rem] [&_select]:scroll-mb-[4.5rem]', BELOW_TEXT)}>{children}</div>
      {panel}
    </div>
  )
}
