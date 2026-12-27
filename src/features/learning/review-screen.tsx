'use client'

import { CircleCheck, Eye, UserPlus } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react'

import { PageContainer } from '@/components/layout/page-container'
import { PlayerProgress } from '@/components/player/player-frame'
import { InBar, useInPlayer } from '@/components/player/task-player'
import { Button, buttonStyles, Card } from '@/components/ui'
import { isSessionEnded } from '@/lib/private-installation/session-ended'
import { Translation } from '@/features/i18n/translation'
import { SignInInNewTab } from '@/features/auth/sign-in-in-new-tab'
import { SignupLink, useSignupOpen } from '@/features/auth/signup-link'
import { Link } from '@/features/i18n/navigation'
import { GenderImage, MemoryHook } from '@/features/memory-hooks/memory-hook'
import { grammaticalCaseNames } from '@/features/words/forms'
import { LinkedSentence } from '@/features/words/linked-sentence'
import { FormCardAnswer, FormCardFields, FormCardPrompt, type CheckedFormCard } from './form-card'
import { PatternCardAnswer, PatternCardField, PatternCardPrompt } from './pattern-card'
import { RetiredWordsNotice } from './retired-words-notice'
import type { RetiredWordView } from './retired-words-service'
import { answerReviewCard, checkFormCard, startReview } from './review-actions'
import { GrammarTopicLink } from '@/features/grammar/topic-link'
import type { MistakeCardView, PhraseCardView, ReviewCardView } from './review-view-model'
import { reviewRatings, type ReviewRating } from './scheduler'

export interface ReviewPreviewCounts {
  dueCards: number
  /** With collocation cards on (#88): the new ones a session would bring today. */
  newCollocationCards?: number
  /** With form cards on (#93): the new ones a session would bring today. */
  newFormCards?: number
  /** With the exam area (#147): new phrase cards today. */
  newPhraseCards?: number
  newWords: number
}

type Tally = Record<ReviewRating, number>

/** Why something could not be saved. */
type Trouble = 'failed' | 'signed-out'

const troubleIn = (outcome: unknown): Trouble =>
  isSessionEnded(outcome) || (outcome as { status?: string }).status === 'visitor' ? 'signed-out' : 'failed'

type Screen =
  | { kind: 'overview'; startError: false | Trouble; starting: boolean }
  | {
      cards: ReviewCardView[]
      /** A form card (#93) or pattern card (#94) the server has checked; its answer is then shown. */
      checked?: CheckedFormCard
      index: number
      kind: 'card'
      pending: boolean
      revealed: boolean
      saveError: false | Trouble
    }
  | { kind: 'done' }

const emptyTally = (): Tally => ({ again: 0, easy: 0, good: 0, hard: 0 })

const ratingKeys: Record<string, ReviewRating> = { '1': 'again', '2': 'hard', '3': 'good', '4': 'easy' }

const ratingStyles: Record<ReviewRating, 'danger' | 'primary' | 'secondary'> = {
  again: 'danger',
  easy: 'secondary',
  good: 'primary',
  hard: 'secondary',
}

type TypedCardView = Extract<ReviewCardView, { cardType: 'pattern' | 'present-forms' }>

/** Form cards (#93) and pattern cards (#94): the learner types the answer and the server checks it. */
const isTyped = (card: ReviewCardView): card is TypedCardView => card.cardType === 'present-forms' || card.cardType === 'pattern'

/** What an answer names of the card as it was shown: an adjective's ending (#95) was asked for exactly its two words. */
const asShown = (card: ReviewCardView) => ({
  cardId: card.id,
  reps: card.reps,
  wordId: card.wordId,
  ...(card.cardType === 'pattern' && card.adjective ? { adjectiveId: card.adjective.id } : {}),
})

/** The ratings a shown card offers: a right form card (#93) hard, good or easy; a wrong one none, it is recorded as again. */
function ratingsFor(screen: Extract<Screen, { kind: 'card' }>): readonly ReviewRating[] {
  if (!screen.checked) return reviewRatings
  return screen.checked.status === 'right' ? reviewRatings.filter((rating) => rating !== 'again') : []
}

function German({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={className} lang="de">
      {children}
    </span>
  )
}

function Prompt({ card, id, revealed }: { card: ReviewCardView; id: string; revealed: boolean }) {
  const t = useTranslations('Review')
  const words = useTranslations('WordExamples')
  const hintID = useId()

  if (card.cardType === 'meaning') {
    return (
      <>
        <p className="text-sm font-semibold text-muted">{t('askMeaning')}</p>
        <p className="mt-3 font-display text-4xl font-semibold tracking-tight text-foreground">
          <German>{card.headword}</German>
        </p>
        {card.example ? (
          <>
            <p className="sr-only" id={hintID}>
              {words('linksHint')}
            </p>
            {/* Its words link to their word pages (#24); the card's own word is marked. */}
            {/* A shared sentence (#88) gaps the word being tested until the answer shows it. */}
            <LinkedSentence
              className="mt-4 text-lg leading-8 text-foreground"
              describedBy={hintID}
              gapLabel={t('gap')}
              revealGaps={revealed}
              segments={card.example.segments}
            />
          </>
        ) : null}
      </>
    )
  }

  if (card.cardType === 'phrase') return <PhrasePrompt card={card} />
  if (card.cardType === 'mistake') {
    return (
      <>
        <p className="text-sm font-semibold text-muted">{t('askMistake')}</p>
        <p className="mt-1 text-sm text-muted">{t('mistakeYours')}</p>
        <p className="mt-1 break-words font-display text-3xl font-semibold tracking-tight text-foreground">
          <German>{card.passage}</German>
        </p>
      </>
    )
  }
  if (card.cardType === 'present-forms') return <FormCardPrompt card={card} />
  if (card.cardType === 'pattern') return <PatternCardPrompt card={card} id={id} />

  if (card.cardType === 'collocation') {
    return (
      <>
        <p className="text-sm font-semibold text-muted">{t('askCollocation')}</p>
        <p className="mt-3 font-display text-4xl font-semibold tracking-tight text-foreground">
          <German>{card.prompt}</German>
        </p>
      </>
    )
  }

  if (card.cardType === 'gender-and-plural') {
    const ask = card.gender && card.plural ? 'askGenderAndPlural' : card.gender ? 'askGender' : 'askPlural'
    return (
      <>
        <p className="text-sm font-semibold text-muted">{t(ask)}</p>
        <p className="mt-3 font-display text-4xl font-semibold tracking-tight text-foreground">
          <German>{card.lemma}</German>
        </p>
      </>
    )
  }

  return (
    <>
      <p className="text-sm font-semibold text-muted">{t('askPrincipalParts')}</p>
      <p className="mt-3 font-display text-4xl font-semibold tracking-tight text-foreground">
        <German>{card.infinitive}</German>
      </p>
    </>
  )
}

/** A phrase card's front (#147): what the phrase is for and to whom, in the interface's language, with its English. */
function PhrasePrompt({ card }: { card: PhraseCardView }) {
  const t = useTranslations('Review')
  const phrases = useTranslations('ExamPhrases')
  return (
    <>
      <p className="text-sm font-semibold text-muted">{t('askPhrase')}</p>
      <p className="mt-3 font-display text-2xl font-semibold text-foreground">{phrases(`purposes.${card.purpose}`)}</p>
      <p className="mt-1 text-sm font-semibold text-muted">{phrases(`registers.${card.register}`)}</p>
      <p className="mt-3 text-lg leading-8 text-foreground" lang="en">
        {card.english}
      </p>
    </>
  )
}

/** The back of a phrase or mistake card (#147): no word page, no memory hook. */
function ExamCardAnswer({ card }: { card: MistakeCardView | PhraseCardView }) {
  const t = useTranslations('Review')
  const phrases = useTranslations('ExamPhrases')
  return (
    <section aria-label={t('answer')} className="mt-6 space-y-3 border-t border-border pt-6" data-testid="review-answer">
      {card.cardType === 'phrase' ? (
        <>
          <p className="break-words text-2xl font-semibold text-foreground">
            <German>{card.german}</German>
          </p>
          <p className="text-sm font-semibold text-muted">{phrases(`registers.${card.register}`)}</p>
          <div>
            <p className="text-sm text-muted">{t('phraseExample')}</p>
            <p className="break-words text-lg leading-8 text-foreground">
              <German>{card.example}</German>
            </p>
          </div>
        </>
      ) : (
        <>
          <div>
            <p className="text-sm text-muted">{t('mistakeBetter')}</p>
            <p className="break-words text-2xl font-semibold text-foreground">
              <German>{card.better}</German>
            </p>
          </div>
          <p className="leading-7 text-foreground" lang="en">
            {card.why.english}
          </p>
          <p className="leading-7 text-muted" lang="de">
            {card.why.german}
          </p>
          {card.topic ? (
            <GrammarTopicLink
              className="inline-block text-sm font-semibold text-foreground underline underline-offset-4"
              topic={card.topic}
            />
          ) : null}
        </>
      )}
    </section>
  )
}

function Answer({ card }: { card: Exclude<ReviewCardView, TypedCardView> }) {
  const t = useTranslations('Review')
  if (card.cardType === 'phrase' || card.cardType === 'mistake') return <ExamCardAnswer card={card} />
  const row = (label: string, value: string) => (
    <div className="flex flex-wrap gap-x-3" key={label}>
      <dt className="min-w-24 text-sm font-semibold text-muted">{label}</dt>
      <dd className="text-lg font-semibold text-foreground">
        <German>{value}</German>
      </dd>
    </div>
  )

  let body: React.ReactNode
  if (card.cardType === 'meaning') {
    body = (
      <>
        <p className="text-sm font-semibold text-muted">{t('meanings')}</p>
        <ol className="mt-2 list-decimal space-y-1 pl-6 text-lg text-foreground">
          {card.meanings.map((meaning) => (
            <li key={meaning}>{meaning}</li>
          ))}
        </ol>
        <Translation bangla={card.example?.banglaTranslation} className="mt-4 leading-7 text-muted" english={card.example?.english ?? null} />
      </>
    )
  } else if (card.cardType === 'collocation') {
    body = (
      <>
        <p className="flex flex-wrap items-baseline gap-x-2 text-2xl font-semibold text-foreground">
          <German>{card.answer}</German>
          {card.grammaticalCase ? (
            <German className="text-lg text-accent-700 dark:text-accent-300">{`+ ${grammaticalCaseNames[card.grammaticalCase]}`}</German>
          ) : null}
        </p>
        {card.example ? (
          <>
            <p className="mt-4 text-lg leading-8 text-foreground" lang="de">
              {card.example.german}
            </p>
            {card.example.english ? <p className="mt-1 leading-7 text-muted">{card.example.english}</p> : null}
          </>
        ) : null}
      </>
    )
  } else if (card.cardType === 'gender-and-plural') {
    body = (
      <dl className="space-y-2">
        {card.gender ? row(t('singular'), card.gender) : null}
        {card.plural ? row(t('plural'), card.plural) : null}
      </dl>
    )
  } else {
    body = (
      <dl className="space-y-2">
        {card.present3sg ? row(t('present'), card.present3sg) : null}
        {row(t('praeteritum'), card.praeteritum)}
        {row(t('perfect'), card.partizip2)}
      </dl>
    )
  }

  return (
    <section aria-label={t('answer')} className="mt-6 border-t border-border pt-6" data-testid="review-answer">
      {body}
      {/* Part of the answer (#86): nothing of them is in the page, or announced, before it shows. */}
      {card.genderImage || card.memoryHook ? (
        <div className="mt-6 space-y-4">
          {card.genderImage ? <GenderImage image={card.genderImage} /> : null}
          {card.memoryHook ? <MemoryHook hook={card.memoryHook} /> : null}
        </div>
      ) : null}
      <Link
        className="mt-4 inline-block text-sm font-semibold text-foreground underline underline-offset-4"
        href={`/words/${card.slug}`}
      >
        {t('wordPage')}
      </Link>
    </section>
  )
}

/**
 * The review screen for a signed-in learner: what waits, then one card at a
 * time (prompt, answer, rating) and a summary. Keyboard: Space shows the
 * answer, 1–4 rate it. A form card (#93) or pattern card (#94) is typed instead: the server checks
 * it, then a right answer is rated and a wrong one goes on to the next card.
 * Every answer names the card as it was shown, so a second submit is never
 * logged twice.
 */
function ReviewScreen({ preview }: { preview: ReviewPreviewCounts }) {
  const inPlayer = useInPlayer()
  const t = useTranslations('Review')
  const [screen, setScreen] = useState<Screen>({ kind: 'overview', startError: false, starting: false })
  const [tally, setTally] = useState<Tally>(emptyTally)
  const showAnswerRef = useRef<HTMLButtonElement>(null)
  const answerRef = useRef<HTMLDivElement>(null)
  const promptID = useId()

  const start = async () => {
    setScreen({ kind: 'overview', startError: false, starting: true })
    try {
      const result = await startReview()
      if (result.status !== 'started') return setScreen({ kind: 'overview', startError: troubleIn(result), starting: false })
      setTally(emptyTally())
      setScreen(
        result.cards.length > 0
          ? { cards: result.cards, index: 0, kind: 'card', pending: false, revealed: false, saveError: false }
          : { kind: 'done' },
      )
    } catch (error) {
      setScreen({ kind: 'overview', startError: troubleIn(error), starting: false })
    }
  }

  const reveal = useCallback(() => {
    setScreen((current) =>
      // A form card's answer comes from the server, once checked.
      current.kind === 'card' && !isTyped(current.cards[current.index])
        ? { ...current, revealed: true }
        : current,
    )
  }, [])

  /** The card after this one, or the summary. */
  const goOn = useCallback((from: Extract<Screen, { kind: 'card' }>) => {
    const index = from.index + 1
    setScreen(
      index < from.cards.length
        ? { cards: from.cards, index, kind: 'card', pending: false, revealed: false, saveError: false }
        : { kind: 'done' },
    )
  }, [])

  const check = async (typed: string[]) => {
    if (screen.kind !== 'card' || screen.revealed || screen.pending) return
    const card = screen.cards[screen.index]
    setScreen({ ...screen, pending: true, saveError: false })

    let result: Awaited<ReturnType<typeof checkFormCard>>
    try {
      result = await checkFormCard({ ...asShown(card), typed })
    } catch (error) {
      return setScreen({ ...screen, pending: false, saveError: troubleIn(error) })
    }

    if (result.status === 'right' || result.status === 'wrong') {
      // A wrong answer is recorded as again already.
      if (result.status === 'wrong') setTally((current) => ({ ...current, again: current.again + 1 }))
      setScreen({ ...screen, checked: { ...result, typed }, pending: false, revealed: true, saveError: false })
    } else if (result.status === 'already-answered' || result.status === 'not-found') goOn(screen)
    else setScreen({ ...screen, pending: false, saveError: troubleIn(result) })
  }

  const rate = useCallback(
    async (rating: ReviewRating) => {
      if (screen.kind !== 'card' || !screen.revealed || screen.pending || !ratingsFor(screen).includes(rating)) return
      const card = screen.cards[screen.index]
      setScreen({ ...screen, pending: true, saveError: false })

      let trouble: false | Trouble = false
      try {
        const shown = card.cardType === 'meaning' && card.exampleId !== undefined ? { example: card.exampleId } : {}
        const typed = screen.checked ? { typed: screen.checked.typed } : {}
        const result = await answerReviewCard({ ...asShown(card), rating, ...shown, ...typed })
        if (!['already-answered', 'answered', 'not-found'].includes(result.status)) trouble = troubleIn(result)
      } catch (error) {
        trouble = troubleIn(error)
      }

      if (trouble) {
        setScreen({ ...screen, pending: false, saveError: trouble })
        return
      }
      setTally((current) => ({ ...current, [rating]: current[rating] + 1 }))
      goOn(screen)
    },
    [goOn, screen],
  )

  // Layout effects, both: the keys work as soon as the learner can see the card. Enter also needs the focus.

  // A new card focuses "Show answer"; a shown answer takes the focus so it is read out.
  const cardIndex = screen.kind === 'card' ? screen.index : -1
  const revealed = screen.kind === 'card' && screen.revealed
  useLayoutEffect(() => {
    if (cardIndex < 0) return
    if (revealed) answerRef.current?.focus()
    else showAnswerRef.current?.focus()
  }, [cardIndex, revealed])

  useLayoutEffect(() => {
    if (screen.kind !== 'card') return
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return
      const space = event.key === ' ' || event.code === 'Space'
      // A form card (#93) is typed: until it is checked, every key is the learner's text.
      if (!screen.revealed && isTyped(screen.cards[screen.index])) return
      if (!screen.revealed && space) {
        event.preventDefault()
        reveal()
        return
      }
      // A wrong form card goes on with Space, or Enter while the answer has the focus (a link keeps its Enter).
      if (screen.checked?.status === 'wrong' && (space || (event.key === 'Enter' && event.target === answerRef.current))) {
        event.preventDefault()
        if (!event.repeat) goOn(screen)
        return
      }
      const rating = ratingKeys[event.key]
      if (screen.revealed && rating && ratingsFor(screen).includes(rating)) {
        event.preventDefault()
        void rate(rating)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goOn, rate, reveal, screen])

  if (screen.kind === 'overview') {
    const nothing = preview.dueCards === 0 && preview.newWords === 0 && !preview.newCollocationCards && !preview.newFormCards && !preview.newPhraseCards
    return (
      <Card className="mt-8 p-6 sm:p-8">
        {nothing ? (
          <p className="leading-7 text-muted">{t('nothingDue')}</p>
        ) : (
          <>
            <p className="text-lg font-semibold text-foreground" data-testid="review-preview">
              {t('dueCards', { count: preview.dueCards })} · {t('newWords', { count: preview.newWords })}
              {preview.newCollocationCards === undefined
                ? null
                : ` · ${t('newCollocationCards', { count: preview.newCollocationCards })}`}
              {preview.newFormCards === undefined ? null : ` · ${t('newFormCards', { count: preview.newFormCards })}`}
              {preview.newPhraseCards === undefined ? null : ` · ${t('newPhraseCards', { count: preview.newPhraseCards })}`}
            </p>
            <Button className="mt-6" disabled={screen.starting} onClick={() => void start()} size="lg">
              {screen.starting ? t('starting') : t('start')}
            </Button>
          </>
        )}
        <TroubleNote says={t('startError')} trouble={screen.startError} />
      </Card>
    )
  }

  if (screen.kind === 'done') {
    return (
      <Card className="mt-8 p-6 sm:p-8" data-testid="review-summary">
        <h2 className="flex items-center gap-2 font-display text-2xl font-semibold text-foreground">
          <CircleCheck aria-hidden="true" className="text-success" size={22} />
          {t('doneTitle')}
        </h2>
        {(() => {
          const answered = reviewRatings.reduce((sum, rating) => sum + tally[rating], 0)
          return (
            <>
              <p className="mt-3 text-lg text-foreground">{t('doneSummary', { count: answered })}</p>
              <p className="mt-2 text-sm text-muted" data-testid="review-summary-ratings">
                {t('doneRatings', tally)}
              </p>
              {answered > 0 ? <p className="mt-2 text-sm text-muted">{t('doneAgainNote')}</p> : null}
            </>
          )
        })()}
        <Button className="mt-6" onClick={() => void start()} variant="secondary">
          {t('reviewAgain')}
        </Button>
      </Card>
    )
  }

  const card = screen.cards[screen.index]
  const ratings = ratingsFor(screen)
  return (
    <Card className="mt-8 p-6 sm:p-8" data-testid="review-card">
      <InBar><PlayerProgress done={screen.index + 1} label={t('progress', { current: screen.index + 1, total: screen.cards.length })} total={screen.cards.length} /></InBar>
      {/* In the player the bar shows it: here it is only for screen readers. */}
      <p className={inPlayer ? 'sr-only' : 'text-xs font-bold uppercase tracking-[0.2em] text-brand-800 dark:text-brand-200'}>
        {t('progress', { current: screen.index + 1, total: screen.cards.length })}
      </p>
      <div className="mt-4">
        <Prompt card={card} id={promptID} revealed={screen.revealed} />
      </div>

      {screen.revealed ? (
        <div className="focus-visible:outline-none" ref={answerRef} tabIndex={-1}>
          {!isTyped(card) ? (
            <Answer card={card} />
          ) : !screen.checked ? null : card.cardType === 'pattern' ? (
            <PatternCardAnswer card={card} checked={screen.checked} />
          ) : (
            <FormCardAnswer card={card} checked={screen.checked} />
          )}
          {ratings.length === 0 ? (
            <Button aria-keyshortcuts="Space" className="mt-6" onClick={() => goOn(screen)} size="lg">
              {t('nextCard')}
            </Button>
          ) : (
            <fieldset className="mt-6" disabled={screen.pending}>
              <legend className="text-sm font-semibold text-foreground">{t('rateLabel')}</legend>
              <div className="mt-3 flex flex-wrap gap-3">
                {ratings.map((rating) => (
                  <button
                    aria-keyshortcuts={String(reviewRatings.indexOf(rating) + 1)}
                    className={buttonStyles({ variant: ratingStyles[rating] })}
                    key={rating}
                    onClick={() => void rate(rating)}
                    type="button"
                  >
                    {t(rating)}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
        </div>
      ) : card.cardType === 'present-forms' ? (
        // A field per card: the next card's start empty.
        <FormCardFields key={screen.index} onCheck={(typed) => void check(typed)} pending={screen.pending} />
      ) : card.cardType === 'pattern' ? (
        <PatternCardField card={card} describedBy={promptID} key={screen.index} onCheck={(typed) => void check(typed)} pending={screen.pending} />
      ) : (
        <Button
          aria-keyshortcuts="Space"
          className="mt-6"
          onClick={reveal}
          ref={showAnswerRef}
          size="lg"
          variant="secondary"
        >
          <Eye aria-hidden="true" size={18} />
          {t('showAnswer')}
        </Button>
      )}

      <TroubleNote says={t('saveError')} trouble={screen.saveError} />
      <p className="mt-6 text-xs text-muted">{t(isTyped(card) ? 'keyboardHintForms' : 'keyboardHint')}</p>
    </Card>
  )
}

/** Says that it did not work, or asks to sign in first: in another tab, as the review stays on this page. */
function TroubleNote({ says, trouble }: { says: string; trouble: false | Trouble }) {
  const t = useTranslations('Review')
  if (!trouble) return null
  return (
    <div className="mt-4 space-y-2">
      <p className="text-sm font-semibold text-error" role="alert">
        {trouble === 'signed-out' ? t('signedOut') : says}
      </p>
      {trouble === 'signed-out' ? <SignInInNewTab /> : null}
    </div>
  )
}

/**
 * The review page: the review screen for a learner, with the notice of their
 * retired words (#41) above it; a sign-up prompt for a visitor (`preview` null).
 */
export function ReviewPageContent({
  preview,
  retiredWords = [],
}: {
  preview: ReviewPreviewCounts | null
  retiredWords?: RetiredWordView[]
}) {
  const t = useTranslations('Review')
  const signupOpen = useSignupOpen()
  const inPlayer = useInPlayer()

  return (
    <PageContainer className={inPlayer ? 'p-0' : 'flex-1 py-12 sm:py-16'} size="narrow">
      <div className="mx-auto max-w-2xl" data-testid="review-page">
        {preview ? (
          <>
            {/* In the player the bar carries the title. */}
            {inPlayer ? null : (
              <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">{t('title')}</h1>
            )}
            <p className="mt-3 text-base leading-7 text-muted">{t('intro')}</p>
            <RetiredWordsNotice words={retiredWords} />
            <ReviewScreen preview={preview} />
          </>
        ) : (
          <>
            <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              {t('visitorTitle')}
            </h1>
            <p className="mt-4 leading-7 text-muted" data-testid="review-signup-prompt">
              <UserPlus aria-hidden="true" className="mr-2 inline" size={16} />
              {t(signupOpen ? 'visitorPrompt' : 'visitorPromptClosed')}{' '}
              <SignupLink className="font-semibold text-foreground underline underline-offset-4">{t('signup')}</SignupLink>
            </p>
          </>
        )}
      </div>
    </PageContainer>
  )
}
