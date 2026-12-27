import type { ExamPhrasesPort, ListedExamPhrase } from './phrase-cards'
import type {
  ContentIndexPort,
  IndexWord,
  LearnerId,
  NewVocabularyEntry,
  ReviewStatePort,
  VocabularyEntry,
  VocabularyRepositoryPort,
  WordId,
  WordReviewSchedule,
  WordReviewState,
} from './types'
import type { SentenceWord } from '@/features/words/sentence-word-repository'
import type { CollocationPair, CollocationPairsPort, HiddenWordsPort } from './collocation-cards'
import type { PresentForms, PresentFormsPort } from './form-cards'
import { suitsMostNouns, type PatternAdjective, type PatternAdjectivesPort } from './adjective-patterns'
import type { PatternNoun, PatternNounsPort } from './patterns'
import type { SentenceQuery, SharedSentence, SharedSentencesPort } from './shared-sentences'
import { isFormCardType, isWordCardType } from './review-types'
import type {
  CardFacts,
  CardFactsPort,
  NewReviewCard,
  NextPatternWords,
  PatternWords,
  RecordedAnswer,
  ReviewCard,
  ReviewCardId,
  ReviewCardRepositoryPort,
  ReviewCardType,
  ReviewLogEntry,
  SentenceShown,
} from './review-types'

/**
 * In-memory repositories for the learning engine's tests (spec #15, seam 2),
 * with the same contract as the Payload ones.
 */
export class InMemoryVocabularyRepository implements VocabularyRepositoryPort {
  private readonly entries = new Map<string, VocabularyEntry[]>()

  private of(learnerId: LearnerId): VocabularyEntry[] {
    const key = String(learnerId)
    const list = this.entries.get(key) ?? []
    this.entries.set(key, list)
    return list
  }

  async findByLearner(learnerId: LearnerId): Promise<VocabularyEntry[]> {
    return this.of(learnerId).map((entry) => ({ ...entry }))
  }

  async findEntry(learnerId: LearnerId, wordId: WordId): Promise<VocabularyEntry | null> {
    const entry = this.of(learnerId).find((existing) => existing.wordId === wordId)
    return entry ? { ...entry } : null
  }

  async add(learnerId: LearnerId, entry: NewVocabularyEntry): Promise<void> {
    const list = this.of(learnerId)
    if (list.some((existing) => existing.wordId === entry.wordId)) {
      throw new Error(`Word ${entry.wordId} is already in the vocabulary`)
    }
    list.push({ ...entry })
  }

  async addMany(learnerId: LearnerId, entries: NewVocabularyEntry[]): Promise<number> {
    const list = this.of(learnerId)
    let added = 0
    for (const entry of entries) {
      if (list.some((existing) => existing.wordId === entry.wordId)) continue
      list.push({ ...entry })
      added += 1
    }
    return added
  }

  async markKnown(learnerId: LearnerId, wordId: WordId): Promise<void> {
    const entry = this.of(learnerId).find((existing) => existing.wordId === wordId)
    if (entry) entry.known = true
  }

  /** Deletes the learner's entry for the word when it matches; whether one was deleted (#41). */
  removeWhere(learnerId: LearnerId, wordId: WordId, matches: (entry: VocabularyEntry) => boolean): boolean {
    const list = this.of(learnerId)
    const index = list.findIndex((existing) => String(existing.wordId) === String(wordId) && matches(existing))
    if (index < 0) return false
    list.splice(index, 1)
    return true
  }
}

export class InMemoryContentIndex implements ContentIndexPort {
  constructor(private readonly words: IndexWord[]) {}

  async findWords(): Promise<IndexWord[]> {
    return [...this.words].sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity))
  }

  async findWord(wordId: WordId): Promise<IndexWord | null> {
    return this.words.find((word) => String(word.id) === String(wordId)) ?? null
  }
}

export class InMemoryReviewStates implements ReviewStatePort {
  constructor(private readonly states: Record<string, WordReviewState[]> = {}) {}

  async findByLearner(learnerId: LearnerId): Promise<WordReviewState[]> {
    return this.states[String(learnerId)] ?? []
  }

  /** These states carry no due date and no answers: a word counts as answered once, and due since it was introduced. */
  async findByWord(learnerId: LearnerId, wordId: WordId): Promise<WordReviewSchedule | null> {
    const state = (await this.findByLearner(learnerId)).find((each) => String(each.wordId) === String(wordId))
    return state ? { ...state, due: state.introducedAt, reps: 1 } : null
  }
}

const isWordCard = (card: ReviewCard) => isWordCardType(card.cardType)

/** The review cards of the engine's tests, with their review log; ids 1, 2, … in the order made. */
export class InMemoryReviewCards implements ReviewCardRepositoryPort {
  private readonly cards = new Map<string, ReviewCard[]>()
  private readonly log = new Map<string, ReviewLogEntry[]>()
  private nextId = 1

  private of(learnerId: LearnerId): ReviewCard[] {
    const key = String(learnerId)
    const list = this.cards.get(key) ?? []
    this.cards.set(key, list)
    return list
  }

  private copy(card: ReviewCard): ReviewCard {
    return structuredClone(card)
  }

  async findByLearner(learnerId: LearnerId): Promise<WordReviewState[]> {
    const byWord = new Map<string, WordReviewState>()
    for (const card of this.of(learnerId).filter(isWordCard)) {
      const key = String(card.wordId)
      const state = byWord.get(key)
      byWord.set(key, {
        introducedAt:
          state && state.introducedAt <= card.createdAt ? state.introducedAt : card.createdAt,
        stabilityDays: Math.min(state?.stabilityDays ?? Infinity, card.scheduling.stability),
        wordId: card.wordId,
      })
    }
    return [...byWord.values()]
  }

  async findByWord(learnerId: LearnerId, wordId: WordId): Promise<WordReviewSchedule | null> {
    const state = (await this.findByLearner(learnerId)).find((each) => String(each.wordId) === String(wordId))
    if (!state) return null
    const cards = this.of(learnerId).filter((card) => isWordCard(card) && String(card.wordId) === String(wordId))
    return {
      ...state,
      due: new Date(Math.min(...cards.map((card) => card.scheduling.due.getTime()))),
      reps: Math.max(...cards.map((card) => card.scheduling.reps)),
    }
  }

  async findDue(learnerId: LearnerId, now: Date): Promise<ReviewCard[]> {
    return this.of(learnerId)
      .filter((card) => card.scheduling.due.getTime() <= now.getTime())
      .sort(
        (a, b) =>
          a.scheduling.due.getTime() - b.scheduling.due.getTime() || Number(a.id) - Number(b.id),
      )
      .map((card) => this.copy(card))
  }

  async findCard(learnerId: LearnerId, cardId: ReviewCardId): Promise<ReviewCard | null> {
    const card = this.of(learnerId).find((existing) => String(existing.id) === String(cardId))
    return card ? this.copy(card) : null
  }

  async findCardTypes(
    learnerId: LearnerId,
    wordIds: readonly WordId[],
  ): Promise<{ cardType: ReviewCardType; wordId: WordId }[]> {
    const wanted = new Set(wordIds.map(String))
    return this.of(learnerId)
      .filter((card) => isWordCard(card) && wanted.has(String(card.wordId)))
      .map(({ cardType, wordId }) => ({ cardType, wordId }))
  }

  async findCollocationCards(learnerId: LearnerId): Promise<ReviewCard[]> {
    return this.of(learnerId)
      .filter((card) => card.cardType === 'collocation')
      .map((card) => this.copy(card))
  }

  async findFormCards(learnerId: LearnerId): Promise<ReviewCard[]> {
    return this.of(learnerId)
      .filter((card) => isFormCardType(card.cardType))
      .map((card) => this.copy(card))
  }

  async findPhraseCards(learnerId: LearnerId): Promise<ReviewCard[]> {
    return this.of(learnerId)
      .filter((card) => card.cardType === 'phrase')
      .map((card) => this.copy(card))
  }

  async makePhraseCardDue(learnerId: LearnerId, phraseId: number, now: Date): Promise<void> {
    for (const card of this.of(learnerId)) {
      if (card.cardType === 'phrase' && Number(card.wordId) === phraseId && card.scheduling.due > now) card.scheduling.due = new Date(now)
    }
  }

  async findSentencesShownSince(learnerId: LearnerId, since: Date): Promise<SentenceShown[]> {
    return (this.log.get(String(learnerId)) ?? []).flatMap((entry) =>
      entry.example !== undefined && entry.example !== null && entry.reviewedAt.getTime() >= since.getTime()
        ? [{ cardId: entry.cardId, example: entry.example }]
        : [],
    )
  }

  async addMany(learnerId: LearnerId, cards: NewReviewCard[]): Promise<number> {
    const list = this.of(learnerId)
    let added = 0
    for (const card of cards) {
      const exists = list.some(
        (existing) =>
          existing.cardType === card.cardType &&
          // A pattern card is one per pattern, whatever its noun; a mistake card one per correction (#147).
          (card.cardType === 'pattern'
            ? existing.pattern === card.pattern
            : card.cardType === 'mistake'
              ? existing.mistake?.source === card.mistake?.source
              : String(existing.wordId) === String(card.wordId)) &&
          // A collocation card is one per pair: its word and its partner.
          (card.cardType !== 'collocation' || String(existing.partnerId) === String(card.partnerId)),
      )
      if (exists) continue
      const id = this.nextId++
      // A mistake card is shown for itself (#147).
      list.push(structuredClone({ ...card, id, ...(card.cardType === 'mistake' ? { wordId: id } : {}) }))
      added += 1
    }
    return added
  }

  async setPatternWords(learnerId: LearnerId, next: readonly NextPatternWords[]): Promise<Map<ReviewCardId, PatternWords>> {
    const words = new Map<ReviewCardId, PatternWords>()
    for (const { adjectiveId, card: read, wordId } of next) {
      const card = this.of(learnerId).find((existing) => existing.id === read.id)
      if (!card) continue
      const unchanged =
        card.scheduling.reps === read.scheduling.reps &&
        card.wordId === read.wordId &&
        (card.adjectiveId ?? null) === (read.adjectiveId ?? null) &&
        (card.lastRating ?? null) === (read.lastRating ?? null)
      if (unchanged) Object.assign(card, { lastRating: null, wordId, ...(adjectiveId == null ? {} : { adjectiveId }) })
      words.set(card.id, { adjectiveId: card.adjectiveId, wordId: card.wordId })
    }
    return words
  }

  async findAnsweredRight(learnerId: LearnerId, cardIds: readonly ReviewCardId[]): Promise<ReviewCardId[]> {
    const log = this.log.get(String(learnerId)) ?? []
    return cardIds.filter((id) => log.some((entry) => entry.cardId === id && entry.rating !== 'again'))
  }

  async recordAnswer(
    learnerId: LearnerId,
    answer: RecordedAnswer,
  ): Promise<'already-recorded' | 'recorded'> {
    const card = this.of(learnerId).find((existing) => String(existing.id) === String(answer.cardId))
    if (!card || card.scheduling.reps !== answer.before.reps) return 'already-recorded'
    if (String(card.wordId) !== String(answer.wordId)) return 'already-recorded'
    if (String(card.adjectiveId ?? '') !== String(answer.adjectiveId ?? '')) return 'already-recorded'

    card.scheduling = structuredClone(answer.after)
    if (answer.example !== undefined) {
      card.lastExample = answer.example
      card.lastRating = answer.rating
    }
    if (card.cardType === 'pattern') card.lastRating = answer.rating
    const key = String(learnerId)
    const { example, ...entry } = answer
    this.log.set(key, [
      ...(this.log.get(key) ?? []),
      structuredClone({ ...entry, ...(example === undefined ? {} : { example }), wordId: card.wordId }),
    ])
    return 'recorded'
  }

  /**
   * Moves the learner's cards of `from` with one of these types to `to`,
   * except a type the learner has for `to` already (#41).
   */
  repoint(learnerId: LearnerId, from: WordId, to: WordId, cardTypes: readonly ReviewCardType[]): void {
    const list = this.of(learnerId)
    for (const card of list) {
      if (String(card.wordId) !== String(from) || !cardTypes.includes(card.cardType)) continue
      const taken = list.some((other) => String(other.wordId) === String(to) && other.cardType === card.cardType)
      if (!taken) card.wordId = to
    }
  }

  /** The learner's review log, oldest first (tests only). */
  logOf(learnerId: LearnerId): ReviewLogEntry[] {
    return structuredClone(this.log.get(String(learnerId)) ?? [])
  }
}

/** #25's pairs for the engine's tests: those whose words are both asked for. */
export class InMemoryCollocationPairs implements CollocationPairsPort {
  constructor(private readonly pairs: CollocationPair[]) {}

  async findPairs(wordIds: readonly WordId[]): Promise<CollocationPair[]> {
    const wanted = new Set(wordIds.map(String))
    return this.pairs.filter((pair) => wanted.has(String(pair.wordId)) && wanted.has(String(pair.partnerId)))
  }
}

/** The verbs with a present change of the engine's tests (#93). */
export class InMemoryPresentForms implements PresentFormsPort {
  constructor(private readonly verbs: PresentForms[]) {}

  async findPresentForms(wordIds: readonly WordId[]): Promise<PresentForms[]> {
    const wanted = new Set(wordIds.map(String))
    return this.verbs.filter((verb) => wanted.has(String(verb.wordId)))
  }
}

/** The nouns of the engine's tests, for pattern cards (#94). */
export class InMemoryPatternNouns implements PatternNounsPort {
  constructor(private readonly nouns: PatternNoun[]) {}

  async findNouns(wordIds: readonly WordId[]): Promise<PatternNoun[]> {
    const wanted = new Set(wordIds.map(String))
    return this.nouns.filter((noun) => wanted.has(String(noun.wordId)))
  }
}

/** The adjectives of the engine's tests (#95): those that go with a noun asked for, and those that suit most nouns. */
export class InMemoryPatternAdjectives implements PatternAdjectivesPort {
  constructor(private readonly adjectives: PatternAdjective[]) {}

  async findAdjectives(wordIds: readonly WordId[]): Promise<PatternAdjective[]> {
    const wanted = new Set(wordIds.map(String))
    return this.adjectives
      .map((adjective) => ({
        ...adjective,
        nounIds: wanted.has(String(adjective.wordId)) ? adjective.nounIds.filter((id) => wanted.has(String(id))) : [],
      }))
      .filter((adjective) => Object.keys(adjective.forms).length > 0 && (adjective.nounIds.length > 0 || suitsMostNouns(adjective)))
  }
}

/** "Hide vulgar and offensive words" in the tests: these import keys are hidden words. */
export class InMemoryHiddenWords implements HiddenWordsPort {
  constructor(private readonly hidden: readonly string[]) {}

  async findHiddenImportKeys(importKeys: string[]): Promise<string[]> {
    return importKeys.filter((key) => this.hidden.includes(key))
  }
}

/** Examples for shared-sentence cards in the tests: those containing a card's word, every token known. */
export class InMemorySharedSentences implements SharedSentencesPort {
  constructor(
    private readonly sentences: SharedSentence[],
    private readonly words: SentenceWord[],
  ) {}

  async findSentences({ cardWordIds, shownIds, vocabulary: knownWordIds }: SentenceQuery) {
    const cardWords = new Set(cardWordIds.map(Number))
    const sentences = this.sentences.filter(
      (sentence) =>
        sentence.tokenLinks.some((token) => typeof token.word === 'number' && cardWords.has(token.word)) &&
        sentence.tokenLinks.every((token) => typeof token.word === 'number' && knownWordIds.has(token.word)),
    )
    const shown = this.sentences
      .filter((sentence) => shownIds.some((id) => String(id) === String(sentence.id)))
      .map(({ germanSentence, id }) => ({ germanSentence, id }))
    return { sentences: structuredClone(sentences), shown, words: this.words }
  }
}

export class InMemoryCardFacts implements CardFactsPort {
  constructor(private readonly facts: CardFacts[]) {}

  async findCardFacts(wordIds: readonly WordId[]): Promise<CardFacts[]> {
    const wanted = new Set(wordIds.map(String))
    return this.facts.filter((fact) => wanted.has(String(fact.wordId)))
  }
}

/** Exam phrases (#147) by id and purpose; `retire` takes one away, as a later exam import would. */
export class InMemoryExamPhrases implements ExamPhrasesPort {
  constructor(private phrases: ListedExamPhrase[]) {}

  async findPhrases(): Promise<ListedExamPhrase[]> {
    return structuredClone(this.phrases)
  }

  async findPhrase(id: number): Promise<ListedExamPhrase | null> {
    const found = this.phrases.find((phrase) => Number(phrase.id) === id)
    return found ? structuredClone(found) : null
  }

  retire(id: number | string): void {
    this.phrases = this.phrases.filter((phrase) => String(phrase.id) !== String(id))
  }
}
