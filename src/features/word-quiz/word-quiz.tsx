'use client'

import { Check, Info, ListChecks, X } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

import { Button, Card, Input } from '@/components/ui'
import { verdictStyles } from '@/features/grammar/exercises/exercise-frame'
import { isAccepted, MAX_ANSWER_LENGTH } from '@/features/grammar/exercises/grading'
import { Translation } from '@/features/i18n/translation'
import { GermanLetters } from '@/features/learning/german-letters'
import { CommonsCredit } from '@/features/recordings/recording-credit'
import { grammaticalCaseNames } from '@/features/words/forms'
import { cn } from '@/lib/cn'
import type { WordQuizQuestion } from './questions'

type Question<Type extends WordQuizQuestion['type']> = Extract<WordQuizQuestion, { type: Type }>

/** `other`: another order than the example's, which may be right too; it doesn't count. */
type Verdict = 'other' | 'right' | 'wrong'

interface VerdictProps {
  /** Null opens the question again. */
  onVerdict: (verdict: null | Verdict) => void
  /** Null while the question is open. */
  verdict: null | Verdict
}

interface QuestionProps<Type extends WordQuizQuestion['type']> extends VerdictProps {
  question: Question<Type>
}

const verdictLooks = {
  other: { Icon: Info, style: 'border-border-strong bg-surface-muted' },
  right: { Icon: Check, style: verdictStyles.right },
  wrong: { Icon: X, style: verdictStyles.wrong },
} as const

const articles = ['der', 'die', 'das'] as const

const germanText = (chunks: ReactNode) => <span lang="de">{chunks}</span>

/**
 * What every question shares: its title, one button that checks and then
 * offers to try again (one element, so the focus stays on it), and a live
 * region that says the verdict in words.
 */
function QuestionFrame({
  answer,
  answerLang,
  children,
  notice,
  onCheck,
  onTryAgain,
  revealed,
  title,
  verdict,
  verdictTexts = { other: 'wrong', right: 'right', wrong: 'wrong' },
}: {
  answer: string
  answerLang: 'de' | 'en'
  children: ReactNode
  /** What is still missing for a check. */
  notice: null | string
  onCheck: () => void
  onTryAgain: () => void
  /** What appears with the answer. */
  revealed?: ReactNode
  title: string
  verdict: null | Verdict
  /** The message that says each verdict. */
  verdictTexts?: Record<Verdict, 'orderOther' | 'orderRight' | 'right' | 'wrong'>
}) {
  const t = useTranslations('WordQuiz')
  const titleID = useId()
  const checked = verdict !== null
  const look = verdict && verdictLooks[verdict]

  return (
    <div aria-labelledby={titleID} role="group">
      <Card className="space-y-4 p-5 sm:p-6">
        <h3 className="font-display text-xl font-semibold text-foreground" id={titleID}>
          {title}
        </h3>
        {children}
        <Button className="min-h-11" onClick={checked ? onTryAgain : onCheck} type="button" variant={checked ? 'secondary' : 'primary'}>
          {checked ? t('tryAgain') : t('check')}
        </Button>
        <p
          className={cn(
            'flex items-start gap-2 text-base font-semibold leading-7 text-foreground',
            look && cn('rounded-xl border px-4 py-3', look.style),
            !checked && !notice && 'sr-only',
          )}
          role="status"
        >
          {look ? (
            <>
              <look.Icon aria-hidden="true" className="mt-1 shrink-0" size={18} />
              <span>
                {t.rich(verdictTexts[verdict], { answer: () => <span lang={answerLang}>{answer}</span> })}
              </span>
            </>
          ) : (
            notice
          )}
        </p>
        {checked ? revealed : null}
      </Card>
    </div>
  )
}

/** One choice among a few. A checked choice stays; the radios stay enabled, so the focus is never lost. */
function Choice({
  answer,
  answerLang,
  onVerdict,
  options,
  prompt,
  title,
  verdict,
}: {
  answer: string
  answerLang: 'de' | 'en'
  options: readonly string[]
  prompt: ReactNode
  title: string
} & VerdictProps) {
  const t = useTranslations('WordQuiz')
  const name = useId()
  const promptID = useId()
  const [choice, setChoice] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)
  const checked = verdict !== null

  const check = () => {
    if (choice === null) return setNotice(t('chooseFirst'))
    onVerdict(choice === answer ? 'right' : 'wrong')
  }

  return (
    <QuestionFrame
      answer={answer}
      answerLang={answerLang}
      notice={notice}
      onCheck={check}
      onTryAgain={() => {
        setChoice(null)
        onVerdict(null)
      }}
      title={title}
      verdict={verdict}
    >
      <p className="text-lg leading-8 text-foreground" id={promptID}>
        {prompt}
      </p>
      <div aria-labelledby={promptID} className="grid gap-2 sm:grid-cols-2" role="radiogroup">
        {options.map((option) => {
          const selected = choice === option
          return (
            <label
              className={cn(
                'flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-border bg-surface px-4 py-2 text-base text-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus',
                selected && 'border-brand-500',
                verdict && selected && verdictLooks[verdict].style,
                checked && 'cursor-default',
              )}
              key={option}
            >
              <input
                aria-disabled={checked}
                checked={selected}
                className="size-4 accent-brand-700"
                name={name}
                onChange={() => {
                  if (checked) return
                  setChoice(option)
                  setNotice(null)
                }}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || checked) return
                  event.preventDefault()
                  check()
                }}
                type="radio"
                value={option}
              />
              <span lang={answerLang}>{option}</span>
            </label>
          )
        })}
      </div>
    </QuestionFrame>
  )
}

/** A written answer, graded exactly: capital letters and umlauts count. */
function Written({
  accepted,
  answer,
  describedBy,
  label,
  onVerdict,
  prompt,
  revealed,
  title,
  verdict,
}: {
  accepted: string[]
  answer: string
  /** The element with what the question shows, read out with the field. */
  describedBy: string
  label: string
  prompt: ReactNode
  revealed?: ReactNode
  title: string
} & VerdictProps) {
  const t = useTranslations('WordQuiz')
  const id = useId()
  const field = useRef<HTMLInputElement>(null)
  const [notice, setNotice] = useState<null | string>(null)
  const checked = verdict !== null

  const check = () => {
    const given = field.current?.value ?? ''
    if (given.trim() === '') return setNotice(t('writeFirst'))
    setNotice(null)
    onVerdict(isAccepted(given, { accepted }) ? 'right' : 'wrong')
  }

  return (
    <QuestionFrame
      answer={answer}
      answerLang="de"
      notice={notice}
      onCheck={check}
      onTryAgain={() => {
        if (field.current) field.current.value = ''
        onVerdict(null)
      }}
      revealed={revealed}
      title={title}
      verdict={verdict}
    >
      {prompt}
      <div>
        <label className="mb-1 block text-sm font-semibold text-foreground" htmlFor={id}>
          {label}
        </label>
        <Input
          aria-describedby={describedBy}
          aria-invalid={checked ? verdict === 'wrong' : undefined}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          className="min-h-11"
          id={id}
          lang="de"
          maxLength={MAX_ANSWER_LENGTH}
          onKeyDown={(event: KeyboardEvent) => {
            if (event.key !== 'Enter' || checked) return
            event.preventDefault()
            check()
          }}
          readOnly={checked}
          ref={field}
          spellCheck={false}
          type="text"
        />
        {checked ? null : <GermanLetters buttonClassName="size-11" field={field} label={t('germanLetters')} />}
      </div>
    </QuestionFrame>
  )
}

function Meaning({ onVerdict, question, verdict }: QuestionProps<'meaning'>) {
  const t = useTranslations('WordQuiz')
  return (
    <Choice
      answer={question.answer}
      answerLang="en"
      onVerdict={onVerdict}
      options={question.options}
      prompt={t.rich('meaningPrompt', { german: germanText, word: question.german })}
      title={t('meaningTitle')}
      verdict={verdict}
    />
  )
}

function Article({ onVerdict, question, verdict }: QuestionProps<'article'>) {
  const t = useTranslations('WordQuiz')
  return (
    <Choice
      answer={question.answer}
      answerLang="de"
      onVerdict={onVerdict}
      options={articles}
      prompt={t.rich('articlePrompt', { german: germanText, word: question.noun })}
      title={t('articleTitle')}
      verdict={verdict}
    />
  )
}

function CaseForm({ onVerdict, question, verdict }: QuestionProps<'case-form'>) {
  const t = useTranslations('WordQuiz')
  const promptID = useId()
  return (
    <Written
      accepted={question.accepted}
      answer={question.answer}
      describedBy={promptID}
      label={t('caseFormLabel')}
      onVerdict={onVerdict}
      prompt={
        <p className="text-lg leading-8 text-foreground" id={promptID}>
          {t.rich('caseFormPrompt', {
            german: germanText,
            grammaticalCase: grammaticalCaseNames[question.grammaticalCase],
            noun: question.noun,
            number: question.number,
          })}
        </p>
      }
      title={t('caseTitle')}
      verdict={verdict}
    />
  )
}

function Case({ onVerdict, question, verdict }: QuestionProps<'case'>) {
  const t = useTranslations('WordQuiz')
  return (
    <Choice
      answer={question.answer}
      answerLang="de"
      onVerdict={onVerdict}
      options={question.options}
      prompt={
        <>
          {t.rich(question.of === 'preposition' ? 'casePrepositionPrompt' : 'casePhrasePrompt', {
            german: germanText,
            word: question.german,
          })}
          {question.meaning ? (
            <span className="block text-base leading-7 text-muted">
              {t.rich('caseMeaning', { english: (chunks) => <span lang="en">{chunks}</span>, meaning: question.meaning })}
            </span>
          ) : null}
        </>
      }
      title={t('caseTitle')}
      verdict={verdict}
    />
  )
}

function Gap({ onVerdict, question, verdict }: QuestionProps<'gap'>) {
  const t = useTranslations('WordQuiz')
  const sentenceID = useId()
  const locale = useLocale()
  return (
    <Written
      accepted={question.accepted}
      answer={question.answer}
      describedBy={sentenceID}
      label={t('gapLabel')}
      onVerdict={onVerdict}
      prompt={
        <div className="space-y-2" id={sentenceID}>
          <p className="text-lg leading-8 text-foreground" lang="de">
            {question.before}
            <span
              aria-label={t('gap')}
              className="mx-1 inline-block w-20 border-b-2 border-border-strong align-baseline"
              // The label is interface text, in a German sentence.
              lang={locale}
              role="img"
            />
            {question.after}
          </p>
          <Translation bangla={question.banglaTranslation} className="text-base leading-7 text-muted" english={question.translation} />
          <p className="text-sm leading-6 text-muted">{t.rich('gapHint', { german: germanText, word: question.hint })}</p>
        </div>
      }
      title={t('gapTitle')}
      verdict={verdict}
    />
  )
}

/**
 * Words to put in order by choosing them one after another: a button each, in
 * place whether its word is placed or not, so that the keyboard and a screen
 * reader never lose it.
 */
function Order({ onVerdict, question, verdict }: QuestionProps<'order'>) {
  const t = useTranslations('WordQuiz')
  /** The places of the chosen words in `question.words`. */
  const [placed, setPlaced] = useState<readonly number[]>([])
  const [notice, setNotice] = useState<null | string>(null)
  const checked = verdict !== null
  const left = question.words.length - placed.length
  const sentenceOf = (words: readonly string[]) => `${[question.start, ...words].join(' ')}${question.end}`
  const given = placed.map((index) => question.words[index])

  return (
    <QuestionFrame
      answer={sentenceOf(question.answer)}
      answerLang="de"
      notice={notice}
      onCheck={() => {
        if (left > 0) return setNotice(t('orderFirst'))
        onVerdict(sentenceOf(given) === sentenceOf(question.answer) ? 'right' : 'other')
      }}
      onTryAgain={() => {
        setPlaced([])
        onVerdict(null)
      }}
      title={t('orderTitle')}
      verdict={verdict}
      verdictTexts={{ other: 'orderOther', right: 'orderRight', wrong: 'orderOther' }}
    >
      <p className="text-base leading-7 text-foreground">{t('orderHelp')}</p>
      <Translation bangla={question.banglaTranslation} className="text-base leading-7 text-muted" english={question.translation} />
      <div
        aria-label={t('orderSentence')}
        aria-live="polite"
        className="min-h-14 rounded-xl border-2 border-dashed border-border-strong px-4 py-3 text-lg leading-8 text-foreground"
        role="group"
      >
        <span lang="de">{left === 0 ? sentenceOf(given) : [question.start, ...given].join(' ')}</span>
        {left > 0 ? <span className="ml-3 text-sm text-muted">{t('orderPlacesLeft', { count: left })}</span> : null}
      </div>
      <ul aria-label={t('orderWords')} className="flex flex-wrap gap-2">
        {question.words.map((word, index) => {
          const chosen = placed.includes(index)
          return (
            <li key={index}>
              <button
                aria-disabled={checked}
                aria-pressed={chosen}
                className={cn(
                  'min-h-11 min-w-11 cursor-pointer rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-base font-medium text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus',
                  chosen && 'border-dashed bg-surface-muted text-muted shadow-none',
                  checked && 'cursor-default',
                )}
                lang="de"
                onClick={() => {
                  if (checked) return
                  setNotice(null)
                  setPlaced(chosen ? placed.filter((other) => other !== index) : [...placed, index])
                }}
                type="button"
              >
                {word}
              </button>
            </li>
          )
        })}
      </ul>
    </QuestionFrame>
  )
}

function Listening({ onVerdict, question, verdict }: QuestionProps<'listening'>) {
  const t = useTranslations('WordQuiz')
  const promptID = useId()
  return (
    <Written
      accepted={question.accepted}
      answer={question.answer}
      describedBy={promptID}
      label={t('listeningLabel')}
      onVerdict={onVerdict}
      prompt={
        <div className="space-y-3">
          <p className="text-lg leading-8 text-foreground" id={promptID}>
            {t('listeningPrompt')}
          </p>
          <audio aria-label={t('recordingLabel')} className="h-11 w-full" controls preload="none" src={question.recordingUrl} />
        </div>
      }
      // Its file page is named after the word, so it comes with the answer.
      revealed={<CommonsCredit fileUrl={question.commonsFileUrl} />}
      title={t('listeningTitle')}
      verdict={verdict}
    />
  )
}

/**
 * The quiz at the end of a word page (#224, #274). Practice only: nothing is sent
 * or stored, and each question is checked on its own.
 */
export function WordQuiz({ questions }: { questions: readonly WordQuizQuestion[] }) {
  const t = useTranslations('WordQuiz')
  const [verdicts, setVerdicts] = useState<Partial<Record<WordQuizQuestion['type'], null | Verdict>>>({})
  if (questions.length === 0) return null

  const results = questions.map((question) => verdicts[question.type] ?? null)
  const counted = results.filter((result) => result !== 'other')
  const done = counted.length > 0 && results.every((result) => result !== null)
  const shared = (type: WordQuizQuestion['type']) => ({
    onVerdict: (verdict: null | Verdict) => setVerdicts((current) => ({ ...current, [type]: verdict })),
    verdict: verdicts[type] ?? null,
  })

  return (
    <section aria-labelledby="word-quiz-title">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-accent-100 text-accent-800 dark:bg-accent-950 dark:text-accent-200">
          <ListChecks aria-hidden="true" size={18} strokeWidth={1.8} />
        </span>
        <h2 className="font-display text-3xl font-semibold tracking-tight text-foreground" id="word-quiz-title">
          {t('title')}
        </h2>
      </div>
      <p className="mt-3 text-sm leading-6 text-muted">{t('note')}</p>
      <div className="mt-6 space-y-4">
        {questions.map((question) => {
          switch (question.type) {
            case 'meaning':
              return <Meaning key={question.type} question={question} {...shared(question.type)} />
            case 'article':
              return <Article key={question.type} question={question} {...shared(question.type)} />
            case 'case-form':
              return <CaseForm key={question.type} question={question} {...shared(question.type)} />
            case 'case':
              return <Case key={question.type} question={question} {...shared(question.type)} />
            case 'gap':
              return <Gap key={question.type} question={question} {...shared(question.type)} />
            case 'order':
              return <Order key={question.type} question={question} {...shared(question.type)} />
            case 'listening':
              return <Listening key={question.type} question={question} {...shared(question.type)} />
          }
        })}
      </div>
      <p className="mt-4 text-lg font-semibold text-foreground" role="status">
        {done ? t('sum', { right: counted.filter((result) => result === 'right').length, total: counted.length }) : null}
      </p>
    </section>
  )
}
