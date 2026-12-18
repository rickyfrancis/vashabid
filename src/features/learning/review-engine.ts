import {
  DEFAULT_DAILY_NEW_FORM_CARD_LIMIT,
  defaultReviewCardOptions,
  type ExamCardOptions,
} from '@/features/learning-options/review-card-options'
import {
  AdjectivePairs,
  articlePatternBefore,
  asksAdjective,
  missingAdjectivePatterns,
  waitsWithPair,
} from './adjective-cards'
import { suitsMostNouns, type PatternAdjectivesPort } from './adjective-patterns'
import { completeCardSets } from './card-sets'
import {
  cardPairs,
  madeToday,
  newCollocationCards,
  pairKey,
  utcDayStart,
  type CollocationPairsPort,
} from './collocation-cards'
import { LearningEngine, type LearnerState } from './engine'
import { shareSlots } from './daily-share'
import {
  gradeForms,
  newPresentFormsCards,
  type CheckedForm,
  type PresentFormsPort,
  type TypedForms,
} from './form-cards'
import { hasEveryArticlePattern, hasNoun, newPatternCards, nextNoun, type AskedPattern } from './pattern-cards'
import { newPhraseCards, type ExamPhrasesPort, type ListedExamPhrase } from './phrase-cards'
import { askPattern, type PatternNoun, type PatternNounsPort } from './patterns'
import { cardTypesFor } from './review-cards'
import { isFormCardType, isWordCardType } from './review-types'
import type {
  CardFactsPort,
  ExampleId,
  NewReviewCard,
  PatternWords,
  ReviewCard,
  ReviewCardId,
  ReviewCardRepositoryPort,
  SentenceShown,
} from './review-types'
import type { ReviewRating, SchedulerProvider, SchedulerState } from './scheduler'
import type { ContentIndexPort, LearnerContext, VocabularyRepositoryPort, WordId } from './types'

type Learner = Extract<LearnerContext, { kind: 'learner' }>

/** The batches wholly in the vocabulary: those before the current batch, or every batch once none is left. */
function knownUpToBatch(state: LearnerState): number {
  const current = state.currentBatch()
  return current === null ? Infinity : current - 1
}

/**
 * One review session: the cards to go through, due cards first, then new
 * cards; and up to which batch the learner knows every word (for the meaning
 * cards' examples).
 */
export interface ReviewSession {
  cards: ReviewCard[]
  knownUpToBatch: number
  /** What each pattern card (#94) asks in this session, by card id. */
  patterns?: ReadonlyMap<ReviewCardId, AskedPattern>
  /**
   * With shared-sentence cards on (#88): the learner's vocabulary (as
   * comprehensible input judges sentences), the words being learnt, and the
   * cards that showed a sentence today (UTC), for the sibling rule.
   */
  sentences?: SessionSentences
}

export interface SessionSentences {
  learning: ReadonlySet<number>
  /** Every sentence a card showed today (UTC), from the review log. */
  shownToday: SentenceShown[]
  vocabulary: ReadonlySet<number>
}

/** What waits before a session starts: cards due now, and today's new words not yet introduced. */
export interface ReviewPreview {
  dueCards: number
  /** With collocation cards on (#88): the new collocation cards a session would make today. */
  newCollocationCards?: number
  /** With form cards on (#93): the new form cards, pattern cards (#94) among them, a session would make today. */
  newFormCards?: number
  /** With the exam area (#147): the new phrase cards a session would make today. */
  newPhraseCards?: number
  newWords: number
}

/**
 * Review (spec #15): introduces today's new words, gives each its review
 * cards, and schedules each answer with the scheduler provider. Content and
 * learner state come through the ports, like the learning engine's.
 */
export type AnswerOutcome =
  | { scheduling: SchedulerState; status: 'answered' }
  | { status: 'already-answered' }
  | { status: 'not-found' }
  /** A form card (#93) rated against its typed forms: a wrong answer is again, a right one is not. */
  | { status: 'refused' }

/** A form card (#93) checked: the right forms only once the answer is right, or recorded as again. */
export type CheckOutcome =
  | { forms: CheckedForm[]; status: 'right' | 'wrong' }
  | { status: 'already-answered' }
  | { status: 'not-found' }
  | { status: 'refused' }

/**
 * An answer as the review screen sends it: the card, how many reviews it had
 * when shown, the word it was shown for, and the rating.
 */
export interface Answer {
  /** On a pattern card about adjective endings (#95) the adjective it asked with. */
  adjectiveId?: WordId
  cardId: ReviewCardId
  /** With shared-sentence cards on (#88): the example the meaning card showed, null for none with an id. */
  example?: ExampleId | null
  rating: ReviewRating
  reps: number
  /** What the learner typed on a form card (#93) or pattern card (#94); the rating is checked against it. */
  typed?: TypedForms
  /** On a pattern card (#94) the noun it asked with. */
  wordId: WordId
}

/** A form card's typed forms, with the card as it was shown. */
export type TypedAnswer = Pick<Answer, 'adjectiveId' | 'cardId' | 'reps' | 'wordId'> & { typed: TypedForms }

/** One kind of card with its own daily limit: the learner's so far, those made today, and whether the option is on. */
interface LimitedCards {
  cards: ReviewCard[]
  madeToday: number
  on: boolean
}

/**
 * The cards made besides a word's card set, each within its own daily limit:
 * collocation cards (#88), and form cards (#93) together with pattern cards (#94).
 */
interface ExtraCardsToday {
  collocation: LimitedCards
  /** The exam area's options (#147), for an account with it; its phrase and mistake cards come up only then. */
  exam: ExamCardOptions | null
  form: LimitedCards
  /** The exam phrases given to the learner whose purpose is on (#147), by id: read once, when first asked for. */
  givenPhrases: () => Promise<ReadonlyMap<string, ListedExamPhrase>>
  phrase: LimitedCards
  wordLearner: Learner
}

/**
 * Whether a due card comes up: a word's card while its word does; a form card
 * (#93) the same while the option is on, a pattern card (#94) while it is on;
 * a collocation card (#88) while its option is on and both its words count.
 */
function comesUp(card: ReviewCard, state: LearnerState, extra: ExtraCardsToday): boolean {
  // An exam phrase's card (#147) also needs its phrase given and its purpose on: `dueCards` asks.
  // A question card (#152) is reviewed in the exam area's tab "Leben in Deutschland".
  if (card.cardType === 'question') return false
  if (card.cardType === 'phrase') return extra.phrase.on
  if (card.cardType === 'mistake') return extra.exam !== null
  if (card.cardType === 'pattern') return extra.form.on
  if (isFormCardType(card.cardType)) return extra.form.on && state.comesUpForReview(card.wordId)
  if (card.cardType !== 'collocation') return state.comesUpForReview(card.wordId)
  if (!extra.collocation.on || card.partnerId === null || card.partnerId === undefined) return false
  return state.pairsWith(card.wordId) && state.pairsWith(card.partnerId)
}

/** What the pattern cards (#94) of a vocabulary ask with. */
interface PatternVocabulary {
  nouns: PatternNoun[]
  /** For adjective endings (#95). */
  pairs: AdjectivePairs
}

/**
 * The nouns of a learner's vocabulary for pattern cards (#94), and their pairs
 * with adjectives (#95), each read when first asked for and again only once
 * the vocabulary has changed.
 */
class VocabularyPatternWords {
  private read: { key: string; nouns: Promise<PatternNoun[]>; pairs?: Promise<AdjectivePairs> } | null = null

  constructor(
    private readonly nounsPort: PatternNounsPort | undefined,
    private readonly adjectivesPort: PatternAdjectivesPort | undefined,
  ) {}

  async nouns(state: LearnerState): Promise<PatternNoun[]> {
    return this.of(state).nouns
  }

  async pairs(state: LearnerState): Promise<AdjectivePairs> {
    const read = this.of(state)
    read.pairs ??= Promise.all([read.nouns, this.adjectivesPort?.findAdjectives(state.pairableWordIds()) ?? []]).then(
      ([nouns, adjectives]) => new AdjectivePairs(nouns, adjectives),
    )
    return read.pairs
  }

  private of(state: LearnerState) {
    const wordIds = state.pairableWordIds()
    const key = wordIds.join()
    if (this.read?.key !== key) this.read = { key, nouns: this.nounsPort?.findNouns(wordIds) ?? Promise.resolve([]) }
    return this.read
  }
}

export class ReviewEngine {
  private readonly learning: LearningEngine
  private readonly random: () => number

  constructor(
    private readonly ports: {
      cards: ReviewCardRepositoryPort
      /** #25's word pairs, for collocation cards (#88). */
      collocations?: CollocationPairsPort
      content: ContentIndexPort
      /** The exam phrases given to learners, for phrase cards (#147). */
      examPhrases?: ExamPhrasesPort
      facts: CardFactsPort
      /** The adjectives' declensions and nouns, for pattern cards about endings (#95). */
      patternAdjectives?: PatternAdjectivesPort
      /** The nouns' case forms, for pattern cards (#94). */
      patternNouns?: PatternNounsPort
      /** The verbs with a present change, for form cards (#93). */
      presentForms?: PresentFormsPort
      /** Picks a pattern card's next noun: a number from 0 up to 1. */
      random?: () => number
      scheduler: SchedulerProvider
      vocabulary: VocabularyRepositoryPort
    },
  ) {
    this.learning = new LearningEngine({
      content: ports.content,
      reviews: ports.cards,
      vocabulary: ports.vocabulary,
    })
    this.random = ports.random ?? Math.random
  }

  /**
   * Starts a session: today's new words (under the daily new-word limit) not
   * yet in review are introduced. A batch-path word enters the vocabulary
   * (added how: batch path; an exam-path word, added how: exam path), and every introduced word gets its cards. Then
   * the cards due by now: those already reviewed first, by due time; then the
   * new ones, in the order they were made. Cards of known, retired or hidden
   * words don't come up. A word whose cards come up and lacks a card type it
   * should have gets it, new.
   */
  async start(learner: Learner, now: Date): Promise<ReviewSession> {
    const words = new VocabularyPatternWords(this.ports.patternNouns, this.ports.patternAdjectives)
    const givenPhrases = this.phrasesOnce(learner)
    let extra = await this.extraCardsOf(learner, now, givenPhrases)
    let before = await this.learning.load(extra.wordLearner)
    // Collocation cards (#88), form cards (#93) and pattern cards (#94) take their slots of the
    // daily new-word limit first, so the batch path, which always fills the
    // limit, leaves them some.
    const made = await this.nextExtraCards(learner, before, extra, words, now)
    if (made.length > 0) {
      await this.ports.cards.addMany(learner.id, made)
      extra = await this.extraCardsOf(learner, now, givenPhrases)
      before = await this.learning.load(extra.wordLearner)
    }
    const introducing = before
      .todaysNewWords(now)
      .filter(({ word }) => !before.hasReviewCards(word.id))

    if (introducing.length > 0) {
      const fromAPath = introducing.flatMap(({ source, word }) =>
        source !== 'vocabulary' && before.entryOf(word.id) === null ? [{ source, word }] : [],
      )
      if (fromAPath.length > 0) {
        await this.ports.vocabulary.addMany(
          learner.id,
          fromAPath.map(({ source, word }) => ({
            addedAt: now,
            addedHow: source,
            known: false,
            retired: false,
            wordId: word.id,
          })),
        )
      }

      const facts = await this.ports.facts.findCardFacts(introducing.map(({ word }) => word.id))
      const factsOf = new Map(facts.map((fact) => [String(fact.wordId), fact]))
      const cards: NewReviewCard[] = introducing.flatMap(({ word }) => {
        const fact = factsOf.get(String(word.id))
        const types = fact ? cardTypesFor(fact) : (['meaning'] as const)
        return types.map((cardType) => ({
          cardType,
          createdAt: now,
          scheduling: this.ports.scheduler.initialState(now),
          wordId: word.id,
        }))
      })
      await this.ports.cards.addMany(learner.id, cards)
    }

    const state = introducing.length > 0 ? await this.learning.load(extra.wordLearner) : before
    const findDue = async () => this.dueCards(learner, state, extra, words, now)
    let due = await findDue()
    // A word whose cards come up gets every card type it lacks (#41: a word
    // back after a move, or a successor whose cards were not all made).
    const dueWords = [
      ...new Map(
        due.filter((card) => isWordCardType(card.cardType)).map((card) => [String(card.wordId), card.wordId]),
      ).values(),
    ]
    if ((await completeCardSets(this.ports, learner.id, dueWords, now)) > 0) due = await findDue()
    const patterns = await this.askedPatterns(due, await this.patternWordsFor(due, state, words), learner)
    return this.sessionOf(learner, state, due, patterns, now)
  }

  /** What a session started now would bring, without introducing anything. */
  async preview(learner: Learner, now: Date): Promise<ReviewPreview> {
    return (await this.previewSession(learner, now)).preview
  }

  /**
   * The preview, and the session its due cards would make: in queue order,
   * with the sentence data when shared-sentence cards are on, so the review
   * service can count what the sibling rule leaves out (#88).
   */
  async previewSession(learner: Learner, now: Date): Promise<{ preview: ReviewPreview; session: ReviewSession }> {
    const words = new VocabularyPatternWords(this.ports.patternNouns, this.ports.patternAdjectives)
    const extra = await this.extraCardsOf(learner, now)
    let state = await this.learning.load(extra.wordLearner)
    const newCards = await this.nextExtraCards(learner, state, extra, words, now)
    // The words get the slots the new collocation and form cards leave: the same state, a lower limit.
    if (newCards.length > 0) {
      state = state.withLearner({
        ...extra.wordLearner,
        dailyNewWordLimit: Math.max(0, extra.wordLearner.dailyNewWordLimit - newCards.length),
      })
    }
    const due = await this.dueCards(learner, state, extra, words, now)
    const preview: ReviewPreview = {
      dueCards: due.length,
      newWords: state.todaysNewWords(now).filter(({ word }) => !state.hasReviewCards(word.id)).length,
    }
    if (extra.collocation.on) {
      preview.newCollocationCards = newCards.filter((card) => card.cardType === 'collocation').length
    }
    if (extra.form.on) preview.newFormCards = newCards.filter((card) => isFormCardType(card.cardType)).length
    if (extra.phrase.on) preview.newPhraseCards = newCards.filter((card) => card.cardType === 'phrase').length
    const patterns = await this.askedPatterns(due, await this.patternWordsFor(due, state, words))
    return { preview, session: await this.sessionOf(learner, state, due, patterns, now) }
  }

  /**
   * The cards due by now that come up: word cards of words in review;
   * collocation cards (#88) and form cards (#93) while their option is on
   * and Wörter still has what they ask: a pair a later import drops or
   * weakens, or a verb it leaves without a present change, takes its card
   * out, the card kept. A pattern card (#94) the same once no noun of the
   * vocabulary fits it.
   */
  private async dueCards(
    learner: Learner,
    state: LearnerState,
    extra: ExtraCardsToday,
    vocabularyWords: VocabularyPatternWords,
    now: Date,
  ): Promise<ReviewCard[]> {
    const due = (await this.ports.cards.findDue(learner.id, now)).filter((card) => comesUp(card, state, extra))
    const [pairs, verbs, words, phrases] = await Promise.all([
      this.availablePairs(due.filter((card) => card.cardType === 'collocation')),
      this.availableVerbs(due.filter((card) => card.cardType === 'present-forms')),
      this.patternWordsFor(due, state, vocabularyWords),
      due.some((card) => card.cardType === 'phrase') ? extra.givenPhrases() : new Map<string, ListedExamPhrase>(),
    ])
    return due.filter((card) => {
      if (card.cardType === 'phrase') return phrases.has(String(card.wordId))
      if (asksAdjective(card)) return words.pairs.fits(card.pattern ?? '')
      if (card.cardType === 'pattern') return hasNoun(card, words.nouns)
      if (card.cardType === 'collocation') return pairs.has(pairKey(card.wordId, card.partnerId ?? ''))
      if (card.cardType === 'present-forms') return verbs.has(String(card.wordId))
      return true
    })
  }

  /** What these cards' pattern cards (#94) can ask with; nothing is read that none of them needs. */
  private async patternWordsFor(
    cards: readonly ReviewCard[],
    state: LearnerState,
    words: VocabularyPatternWords,
  ): Promise<PatternVocabulary> {
    const [nouns, pairs] = await Promise.all([
      cards.some((card) => card.cardType === 'pattern' && !asksAdjective(card)) ? words.nouns(state) : [],
      cards.some(asksAdjective) ? words.pairs(state) : new AdjectivePairs([], []),
    ])
    return { nouns, pairs }
  }

  /**
   * What these cards' pattern cards (#94) ask, each with its noun (and
   * adjective, #95), or the next. For a session (with its `learner`) next
   * words are stored first, so the answer is graded against the words that
   * were asked, and a reload or a second tab asks the same; a preview stores
   * nothing.
   */
  private async askedPatterns(
    cards: readonly ReviewCard[],
    { nouns, pairs }: PatternVocabulary,
    learner?: Learner,
  ): Promise<ReadonlyMap<ReviewCardId, AskedPattern>> {
    const nextWords = (card: ReviewCard): null | PatternWords => {
      if (asksAdjective(card)) return pairs.next(card.pattern ?? '', card, this.random)
      const wordId = nextNoun(card, nouns, this.random)
      return wordId === null ? null : { wordId }
    }
    const chosen = cards.flatMap((card) => {
      const words = card.cardType === 'pattern' ? nextWords(card) : null
      return words ? [{ card, ...words }] : []
    })
    const changed = chosen.filter(({ card, ...words }) => !waitsWithPair(card, words))
    const stored = learner && changed.length > 0 ? await this.ports.cards.setPatternWords(learner.id, changed) : null

    const nounsById = new Map(nouns.map((noun) => [String(noun.wordId), noun]))
    return new Map(
      chosen.flatMap(({ card, ...next }): [ReviewCardId, AskedPattern][] => {
        const { adjectiveId, wordId } = stored?.get(card.id) ?? next
        const pattern = card.pattern ?? ''
        if (adjectiveId != null) {
          const asked = pairs.ask(pattern, { adjectiveId, wordId })
          return asked ? [[card.id, { adjectiveId, question: asked.question, wordId }]] : []
        }
        const noun = nounsById.get(String(wordId))
        const asked = noun && askPattern(pattern, noun)
        return asked ? [[card.id, { question: asked.question, wordId: noun.wordId }]] : []
      }),
    )
  }

  /** Which of these collocation cards' pairs #25 still has, strong, by pair key. */
  private async availablePairs(cards: readonly ReviewCard[]): Promise<ReadonlySet<string>> {
    if (cards.length === 0 || !this.ports.collocations) return new Set()
    const wordIds = [...new Set(cards.flatMap((card) => [Number(card.wordId), Number(card.partnerId)]))]
    const pairs = cardPairs(await this.ports.collocations.findPairs(wordIds))
    return new Set(pairs.map((pair) => pairKey(pair.wordId, pair.partnerId)))
  }

  /** The exam phrases given to learners (#147) whose purpose the learner has on, by id. */
  private async readGivenPhrases(exam: ExamCardOptions | null): Promise<ReadonlyMap<string, ListedExamPhrase>> {
    if (!exam || !this.ports.examPhrases) return new Map()
    const phrases = await this.ports.examPhrases.findPhrases()
    return new Map(phrases.filter((phrase) => !exam.purposesOff.includes(phrase.purpose)).map((phrase) => [String(phrase.id), phrase]))
  }

  /** The exam phrases given to the learner (#147), read when first asked for and then kept. */
  private phrasesOnce(learner: Learner): () => Promise<ReadonlyMap<string, ListedExamPhrase>> {
    let given: Promise<ReadonlyMap<string, ListedExamPhrase>> | undefined
    return () => (given ??= this.readGivenPhrases(learner.review?.exam ?? null))
  }

  /** Whether this exam phrase (#147) is given to learners and its purpose is on: the one phrase is read. */
  private async isPhraseGiven(exam: ExamCardOptions, id: number | string): Promise<boolean> {
    const phrase = await this.ports.examPhrases?.findPhrase(Number(id))
    return Boolean(phrase) && !exam.purposesOff.includes(phrase!.purpose)
  }

  /** Which of these form cards' verbs still have a present change. */
  private async availableVerbs(cards: readonly ReviewCard[]): Promise<ReadonlySet<string>> {
    if (cards.length === 0 || !this.ports.presentForms) return new Set()
    const verbs = await this.ports.presentForms.findPresentForms(cards.map((card) => card.wordId))
    return new Set(verbs.map((verb) => String(verb.wordId)))
  }

  /**
   * A session of these due cards: those already reviewed first, then the new
   * ones; with shared-sentence cards on (#88), what the sentence choice
   * needs: the vocabulary, the words being learnt and the sentences shown today.
   */
  private async sessionOf(
    learner: Learner,
    state: LearnerState,
    due: ReviewCard[],
    patterns: ReadonlyMap<ReviewCardId, AskedPattern>,
    now: Date,
  ): Promise<ReviewSession> {
    const session: ReviewSession = {
      cards: [
        ...due.filter((card) => card.scheduling.reps > 0),
        ...due.filter((card) => card.scheduling.reps === 0),
      ],
      knownUpToBatch: knownUpToBatch(state),
      ...(patterns.size > 0 ? { patterns } : {}),
    }
    if ((learner.review ?? defaultReviewCardOptions).sharedSentenceCards) {
      const vocabulary = state.knownWordIds()
      session.sentences = {
        learning: new Set([...vocabulary].filter((wordId) => state.comesUpForReview(wordId))),
        shownToday: await this.ports.cards.findSentencesShownSince(learner.id, new Date(utcDayStart(now))),
        vocabulary,
      }
    }
    return session
  }

  /**
   * Collocation cards (#88), and form cards (#93) with pattern cards (#94): the learner's cards so far,
   * whether they have them on, and the learner as the words see them. Each
   * such card made today took one slot of the daily new-word limit, so the
   * words get fewer, whether or not its option is on now: switching it off
   * the same day gives no slot back. `givenPhrases`: one engine call reads the exam phrases once (#147).
   */
  private async extraCardsOf(learner: Learner, now: Date, givenPhrases = this.phrasesOnce(learner)): Promise<ExtraCardsToday> {
    const options = learner.review ?? defaultReviewCardOptions
    const exam = options.exam ?? null
    const [collocationCards, formCards, phraseCards] = await Promise.all([
      this.ports.cards.findCollocationCards(learner.id),
      this.ports.cards.findFormCards(learner.id),
      // Only with the exam area (#147): a review without it reads nothing more than before.
      exam ? this.ports.cards.findPhraseCards(learner.id) : [],
    ])
    const collocation: LimitedCards = {
      cards: collocationCards,
      madeToday: madeToday(collocationCards, now),
      on: options.collocationCards && this.ports.collocations !== undefined,
    }
    const form: LimitedCards = {
      cards: formCards,
      madeToday: madeToday(formCards, now),
      on: options.formCards === true && (this.ports.presentForms ?? this.ports.patternNouns) !== undefined,
    }
    const phrase: LimitedCards = {
      cards: phraseCards,
      madeToday: madeToday(phraseCards, now),
      on: exam !== null && this.ports.examPhrases !== undefined,
    }
    return {
      collocation,
      exam,
      form,
      givenPhrases,
      phrase,
      wordLearner: {
        ...learner,
        dailyNewWordLimit: Math.max(0, learner.dailyNewWordLimit - collocation.madeToday - form.madeToday - phrase.madeToday),
      },
    }
  }

  /**
   * Today's next new collocation and form cards, each kind within its own
   * daily limit, together at most half of the daily new-word limit, and only
   * in its slots today's new words left: pairs whose words both count,
   * strongest first; verbs with a present change, in the order they came into
   * review, and patterns enough nouns fit (#94). With both kinds waiting they
   * take turns (`shareSlots`), and so do verbs and patterns within theirs.
   */
  private async nextExtraCards(
    learner: Learner,
    state: LearnerState,
    { collocation, exam, form, givenPhrases, phrase, wordLearner }: ExtraCardsToday,
    words: VocabularyPatternWords,
    now: Date,
  ): Promise<NewReviewCard[]> {
    if (!collocation.on && !form.on && !phrase.on) return []
    const options = learner.review ?? defaultReviewCardOptions
    // The words introduced today keep their slots.
    const introducedToday = state.todaysNewWords(now).filter(({ word }) => state.hasReviewCards(word.id)).length
    // At most half of the daily new words: collocation and form cards never crowd them out.
    const slots = Math.min(
      Math.floor(learner.dailyNewWordLimit / 2) - collocation.madeToday - form.madeToday - phrase.madeToday,
      wordLearner.dailyNewWordLimit - introducedToday,
    )
    if (slots <= 0) return []

    const collocationSlots = Math.min(options.dailyNewCollocationCardLimit - collocation.madeToday, slots)
    const collocationCards =
      collocation.on && this.ports.collocations && collocationSlots > 0
        ? newCollocationCards(
            cardPairs(await this.ports.collocations.findPairs(state.pairableWordIds())),
            collocation.cards,
            collocationSlots,
            this.ports.scheduler,
            now,
          )
        : []

    const formSlots = Math.min(
      (options.dailyNewFormCardLimit ?? DEFAULT_DAILY_NEW_FORM_CARD_LIMIT) - form.madeToday,
      slots,
    )
    const inReview = form.on ? state.wordsInReview() : []
    const verbCards = form.cards.filter((card) => card.cardType === 'present-forms')
    const newVerbCards =
      form.on && this.ports.presentForms && formSlots > 0
        ? newPresentFormsCards(
            inReview,
            await this.ports.presentForms.findPresentForms(inReview),
            verbCards,
            formSlots,
            this.ports.scheduler,
            now,
          )
        : []
    const patternCards = form.cards.filter((card) => card.cardType === 'pattern')
    const newArticleCards =
      form.on && formSlots > 0 && !hasEveryArticlePattern(patternCards)
        ? newPatternCards(await words.nouns(state), patternCards, formSlots, this.ports.scheduler, this.random, now)
        : []
    // The adjective endings (#95) come after the article patterns: they take the slots those leave.
    const newPatterns = form.on
      ? [...newArticleCards, ...(await this.newAdjectiveCards(learner, state, patternCards, formSlots - newArticleCards.length, words, now))]
      : []
    const formCards = shareSlots(
      { cards: verbCards, next: newVerbCards },
      { cards: patternCards, next: newPatterns },
      formSlots,
      now,
    )
    const wordCards = shareSlots(
      { cards: collocation.cards, next: collocationCards },
      { cards: form.cards, next: formCards },
      slots,
      now,
    )
    // Phrase cards (#147) take turns with the other two together.
    const phraseSlots = Math.min((exam?.dailyNewPhraseCardLimit ?? 0) - phrase.madeToday, slots)
    const phraseCards =
      phrase.on && exam && phraseSlots > 0
        ? newPhraseCards([...(await givenPhrases()).values()], phrase.cards, exam.purposesOff, phraseSlots, this.ports.scheduler, now)
        : []
    return shareSlots(
      { cards: [...collocation.cards, ...form.cards], next: wordCards },
      { cards: phrase.cards, next: phraseCards },
      slots,
      now,
    )
  }

  /**
   * The next new pattern cards about adjective endings (#95), in the order of
   * introduction, each with its first words: the patterns whose article
   * pattern was answered right once and that enough nouns fit; at most `slots`.
   */
  private async newAdjectiveCards(
    learner: Learner,
    state: LearnerState,
    patternCards: readonly ReviewCard[],
    slots: number,
    words: VocabularyPatternWords,
    now: Date,
  ): Promise<NewReviewCard[]> {
    if (slots <= 0 || !this.ports.patternAdjectives) return []
    const patterns = await this.introducible(learner, patternCards)
    if (patterns.length === 0) return []
    const pairs = await words.pairs(state)
    const cards: NewReviewCard[] = []
    for (const pattern of patterns) {
      if (cards.length >= slots) break
      const first = pairs.enoughFor(pattern) ? pairs.next(pattern, null, this.random) : null
      if (!first) continue
      cards.push({ ...first, cardType: 'pattern', createdAt: now, pattern, scheduling: this.ports.scheduler.initialState(now) })
    }
    return cards
  }

  /**
   * The adjective patterns (#95) without a card that wait for nothing more.
   * The review log says which article patterns were answered right; it is
   * read only for the cards that don't say so themselves.
   */
  private async introducible(learner: Learner, patternCards: readonly ReviewCard[]): Promise<string[]> {
    const missing = missingAdjectivePatterns(patternCards).map((pattern) => ({ before: articlePatternBefore(pattern), pattern }))
    const awaited = new Set(missing.map(({ before }) => before))
    const answered = patternCards.filter((card) => awaited.has(card.pattern ?? '') && card.scheduling.reps > 0)
    const isRight = (card: ReviewCard) => card.lastRating != null && card.lastRating !== 'again'
    const unsure = answered.filter((card) => !isRight(card)).map((card) => card.id)
    const inLog = new Set(unsure.length > 0 ? await this.ports.cards.findAnsweredRight(learner.id, unsure) : [])
    const right = new Set(answered.filter((card) => isRight(card) || inLog.has(card.id)).map((card) => card.pattern))
    return missing.filter(({ before }) => before === null || right.has(before)).map(({ pattern }) => pattern)
  }

  /**
   * Answers a card: the scheduler gives its next state, and the card's new
   * state and its review log entry are written together. An answer to a card
   * no longer in the state it was shown in (a double submit, or a second tab)
   * changes nothing and is reported as already answered. A card that moved to
   * another word since it was shown, or whose word no longer comes up, is not
   * found.
   */
  async answer(learner: Learner, answer: Answer, now: Date): Promise<AnswerOutcome> {
    const card = await this.shownCard(learner, answer)
    if ('status' in card) return card
    if (isFormCardType(card.cardType)) {
      const forms = await this.gradedForms(learner, card, answer.typed ?? [])
      if (forms === 'not-found') return { status: 'not-found' }
      // The server's own verdict decides: a wrong answer is again, a right one hard, good or easy.
      if (!forms || forms.every((form) => form.right) === (answer.rating === 'again')) return { status: 'refused' }
    }
    return this.record(learner, card, answer, now)
  }

  /**
   * Checks a form card's typed forms (#93), or a pattern card's article and noun (#94). A wrong answer is recorded as
   * again at once, before the right forms leave the server, so reloading the
   * page can't turn it into a right one; a right answer is recorded when the
   * learner rates it (`answer`, which grades it again).
   */
  async check(learner: Learner, answer: TypedAnswer, now: Date): Promise<CheckOutcome> {
    const card = await this.shownCard(learner, answer)
    if ('status' in card) return card
    if (!isFormCardType(card.cardType)) return { status: 'not-found' }
    const forms = await this.gradedForms(learner, card, answer.typed)
    if (forms === 'not-found') return { status: 'not-found' }
    if (!forms) return { status: 'refused' }
    if (forms.every((form) => form.right)) return { forms, status: 'right' }

    const recorded = await this.record(learner, card, { rating: 'again' }, now)
    return recorded.status === 'answered' ? { forms, status: 'wrong' } : recorded
  }

  /**
   * A form or pattern card's typed forms graded; null when they don't fit the
   * card, `not-found` once its verb has no present change, or its noun no such form.
   */
  private async gradedForms(learner: Learner, card: ReviewCard, typed: TypedForms): Promise<CheckedForm[] | 'not-found' | null> {
    if (asksAdjective(card)) {
      const accepted = await this.adjectiveAnswers(learner, card)
      return accepted ? gradeForms(typed, [accepted]) : 'not-found'
    }
    if (card.cardType === 'pattern') {
      const [noun] = (await this.ports.patternNouns?.findNouns([card.wordId])) ?? []
      const asked = noun && askPattern(card.pattern ?? '', noun)
      return asked ? gradeForms(typed, [asked.accepted]) : 'not-found'
    }
    const [verb] = (await this.ports.presentForms?.findPresentForms([card.wordId])) ?? []
    return verb ? gradeForms(typed, verb.accepted) : 'not-found'
  }

  /** The right answers to an adjective pattern card (#95); null once its two words no longer make a pair of this learner's. */
  private async adjectiveAnswers(learner: Learner, card: ReviewCard): Promise<null | string[]> {
    const adjectiveId = card.adjectiveId ?? ''
    const [nouns, adjectives] = await Promise.all([
      this.ports.patternNouns?.findNouns([card.wordId]) ?? [],
      this.ports.patternAdjectives?.findAdjectives([card.wordId, adjectiveId]) ?? [],
    ])
    const adjective = adjectives.find((candidate) => String(candidate.wordId) === String(adjectiveId))
    if (!adjective) return null
    // One that suits most nouns is asked whether it is in the vocabulary or not.
    if (!suitsMostNouns(adjective) && !(await this.learning.allCount(learner, [adjectiveId]))) return null
    return new AdjectivePairs(nouns, [adjective]).ask(card.pattern ?? '', card)?.accepted ?? null
  }

  /** The card an answer is for, if it is still as it was shown and still comes up. */
  private async shownCard(
    learner: Learner,
    answer: Pick<Answer, 'adjectiveId' | 'cardId' | 'reps' | 'wordId'>,
  ): Promise<ReviewCard | { status: 'already-answered' } | { status: 'not-found' }> {
    const card = await this.ports.cards.findCard(learner.id, answer.cardId)
    if (!card) return { status: 'not-found' }
    // The card moved to another word since it was shown (#41), or its word no
    // longer comes up (removed, retired, known, hidden): the answer is not for
    // this card as it is now, so it is not logged.
    // The same for a pattern card (#94) that asks with another noun by now, or another adjective (#95).
    if (String(card.wordId) !== String(answer.wordId)) return { status: 'not-found' }
    if (String(card.adjectiveId ?? '') !== String(answer.adjectiveId ?? '')) return { status: 'not-found' }
    if (card.cardType === 'phrase' || card.cardType === 'mistake') {
      // The exam area's cards (#147) come up with its feature; a phrase card while its phrase is given and its purpose on.
      const exam = learner.review?.exam ?? null
      if (!exam) return { status: 'not-found' }
      if (card.cardType === 'phrase' && !(await this.isPhraseGiven(exam, card.wordId))) return { status: 'not-found' }
    } else if (card.cardType === 'collocation') {
      // Collocation cards come up while the option is on and both words count (#88).
      if (!learner.review?.collocationCards || card.partnerId === null || card.partnerId === undefined) {
        return { status: 'not-found' }
      }
      if (!(await this.learning.allCount(learner, [card.wordId, card.partnerId]))) return { status: 'not-found' }
    } else if (card.cardType === 'pattern') {
      // Pattern cards come up while the option is on and their noun counts, known or not (#94).
      if (!learner.review?.formCards) return { status: 'not-found' }
      if (!(await this.learning.allCount(learner, [card.wordId]))) return { status: 'not-found' }
    } else {
      // Form cards come up while the option is on (#93).
      if (isFormCardType(card.cardType) && !learner.review?.formCards) return { status: 'not-found' }
      if (!(await this.learning.comesUpForReview(learner, card.wordId))) return { status: 'not-found' }
    }
    return card.scheduling.reps === answer.reps ? card : { status: 'already-answered' }
  }

  /** Writes an answer: the scheduler's next state and the review log entry, together. */
  private async record(
    learner: Learner,
    card: ReviewCard,
    { example, rating }: Pick<Answer, 'example' | 'rating'>,
    now: Date,
  ): Promise<Extract<AnswerOutcome, { status: 'already-answered' | 'answered' }>> {
    const after = this.ports.scheduler.next(card.scheduling, rating, now)
    const recorded = await this.ports.cards.recordAnswer(learner.id, {
      after,
      before: card.scheduling,
      cardId: card.id,
      rating,
      reviewedAt: now,
      wordId: card.wordId,
      ...(card.cardType === 'pattern' ? { pattern: card.pattern ?? '' } : {}),
      ...(card.cardType === 'phrase' || card.cardType === 'mistake' ? { subject: card.cardType } : {}),
      ...(card.adjectiveId == null ? {} : { adjectiveId: card.adjectiveId }),
      ...(example === undefined ? {} : { example }),
    })
    return recorded === 'recorded' ? { scheduling: after, status: 'answered' } : { status: 'already-answered' }
  }
}
