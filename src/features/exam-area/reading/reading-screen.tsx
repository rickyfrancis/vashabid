'use client'

import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState, type ReactNode } from 'react'

import { Button, buttonStyles } from '@/components/ui'
import { examParts } from '@/features/exam/parts'
import { Link, useRouter } from '@/features/i18n/navigation'
import { cn } from '@/lib/cn'
import { AttemptClock, EndAttempt } from '../item-tasks/attempt-controls'
import { CheckedItemCard } from '../item-tasks/checked-item'
import { GapField, ItemField, type MatchTargets } from '../item-tasks/item-fields'
import { letterOf } from '../item-tasks/rules'
import { useAttempt } from '../item-tasks/use-attempt'
import { finishReading, saveReadingAnswers } from './actions'
import { passageOf, ReadingTexts } from './reading-text'
import type { ReadingAttemptView } from './types'
import { WordPanel } from './word-panel'

type Open = Extract<ReadingAttemptView, { kind: 'open' }>
type Finished = Extract<ReadingAttemptView, { kind: 'finished' }>

/** An attempt at a reading task (#139): first to answer, then with what was right and why. */
export function ReadingScreen({ attempt, nextTaskId }: { attempt: ReadingAttemptView; nextTaskId: null | number }) {
  const t = useTranslations('ExamReading')
  const [sawItOpen] = useState(attempt.kind === 'open')

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground" lang="de">{examParts[attempt.part].label}</h1>
        <Link className={buttonStyles({ size: 'md', variant: 'ghost' })} href="/exam/practise">
          <X aria-hidden="true" size={16} />
          {t('leave')}
        </Link>
      </div>
      {attempt.kind === 'open' ? <OpenAttempt attempt={attempt} /> : <FinishedAttempt attempt={attempt} hasJustEnded={sawItOpen} nextTaskId={nextTaskId} />}
    </div>
  )
}

/** The ads to choose from, by their headings. */
function useTargets({ part, texts }: ReadingAttemptView): MatchTargets | undefined {
  const t = useTranslations('ExamReading')
  if (part !== 'lesen-2') return undefined
  return { labels: texts.map(({ heading, pieces }) => heading ?? pieces.map(({ text }) => text).join('').slice(0, 30)), none: t('noAdFits') }
}

function OpenAttempt({ attempt }: { attempt: Open }) {
  const t = useTranslations('ExamReading')
  const router = useRouter()
  const targets = useTargets(attempt)
  const { answer, answers, end, ending, isTimeUp, left, sending } = useAttempt({
    answers: attempt.answers,
    finish: finishReading,
    id: attempt.id,
    msLeft: attempt.msLeft,
    onEnded: () => router.refresh(),
    save: saveReadingAnswers,
  })
  const isLocked = isTimeUp || ending === 'running'
  const field = (index: number) => ({ answer: answers[index] ?? null, disabled: isLocked, onAnswer: (given: null | string) => answer(index, given) })
  const hasGaps = attempt.part === 'lesen-5'

  return (
    <>
      <div className="space-y-2 leading-7">
        <p className="text-muted">{t(`instructions.${attempt.part}`)}</p>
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
          mode={attempt.mode}
          onEnd={end}
          sending={sending}
          total={attempt.items.length}
        />
      </TextBesideItems>
    </>
  )
}

function FinishedAttempt({ attempt, hasJustEnded, nextTaskId }: { attempt: Finished; hasJustEnded: boolean; nextTaskId: null | number }) {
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
          <CheckedItemCard checked={each} item={item} key={item.index} onShowInText={proven.has(item.number) ? () => showPassage(item.number) : undefined} targets={targets} />
        ))}
        <div className="grid gap-2">
          {nextTaskId === null ? null : <Link className={buttonStyles({ size: 'lg' })} href={`/exam/practise/reading/${nextTaskId}`}>{t('nextTask')}</Link>}
          <Link className={buttonStyles({ size: 'lg', variant: 'secondary' })} href="/exam/practise">{t('toPractise')}</Link>
        </div>
      </TextBesideItems>
    </>
  )
}

const rightWord = ({ checked, item }: { checked: Finished['checked'][string]; item: Finished['items'][number] }) =>
  item.options.find((_, index) => letterOf(index) === checked.right)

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
        {clock ? <div className="sticky top-0 z-20 flex justify-end bg-background py-2">{clock}</div> : null}
        {hint}
        <section aria-label={name} className="rounded-2xl border border-border bg-surface-raised p-4">{texts}</section>
        {children}
        {panel}
      </div>
    )
  }
  return (
    <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
      {hint ? <div className="lg:col-span-2">{hint}</div> : null}
      <div className="sticky top-0 z-20 -mx-1 bg-background px-1 pb-3 pt-2">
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
            isLarge ? 'max-h-[70dvh]' : 'max-h-[38dvh]',
          )}
          // A keyboard scrolls what has the focus.
          tabIndex={0}
        >
          {texts}
        </section>
      </div>
      {/* What gets the focus comes to a stop below the window with the text and above the navigation. */}
      <div className="space-y-3 lg:pt-2 max-lg:[&_input]:scroll-mt-[calc(38dvh+10rem)] max-lg:[&_select]:scroll-mt-[calc(38dvh+10rem)] [&_input]:scroll-mb-24 [&_select]:scroll-mb-24">{children}</div>
      {panel}
    </div>
  )
}
