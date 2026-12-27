import { isHiddenWord } from '@/features/learning-options/hidden-words'
import { cefrLevelShares, type CefrLevelShare } from './cefr-shares'
import { coverageOf, type Coverage } from './coverage'
import { vocabularyByStage, type VocabularyByStage } from './vocabulary-stages'
import type {
  AddedHow,
  BatchProgress,
  ContentIndexPort,
  IndexWord,
  LearnerContext,
  LearnerId,
  LearningStage,
  NewWord,
  ReviewStatePort,
  VocabularyEntry,
  VocabularyRepositoryPort,
  WordId,
  WordReviewState,
} from './types'

/** FSRS stability (days) from which a word in review counts as learnt (spec #15). */
export const LEARNT_STABILITY_DAYS = 21

/** A known word is learnt; a word in review is learnt once it is solidly remembered. */
export function learningStageOf(
  entry: Pick<VocabularyEntry, 'known'>,
  review?: Pick<WordReviewState, 'stabilityDays'> | null,
): LearningStage {
  if (entry.known) return 'learnt'
  return (review?.stabilityDays ?? 0) >= LEARNT_STABILITY_DAYS ? 'learnt' : 'learning'
}

export interface VocabularyEntryView {
  addedAt: Date
  addedHow: AddedHow
  known: boolean
  stage: LearningStage
}

/** A word in review: its learning stage, and when its next card is due (null: none of them comes up). Or not yet in review. */
export type WordReviewStatus =
  | { kind: 'scheduled'; due: Date | null; stage: LearningStage }
  | { kind: 'waiting' }

export type AddWordOutcome = 'added' | 'already-in-vocabulary' | 'marked-known'

const key = (id: WordId) => String(id)

/**
 * A word's review cards come up when it is active and published, in the
 * vocabulary, neither known nor retired, and not hidden from this learner.
 */
function comesUp(
  learner: Pick<LearnerContext, 'options'>,
  entry: VocabularyEntry | null | undefined,
  word: IndexWord | null | undefined,
): boolean {
  if (!entry || !word || entry.known || entry.retired) return false
  return !(learner.options.hideVulgarAndOffensiveWords && isHiddenWord(word))
}

/**
 * What the engine knows about one learner (or visitor), loaded once; every
 * question after that is answered from memory.
 */
export class LearnerState {
  private readonly entries: Map<string, VocabularyEntry>
  private readonly reviews: Map<string, WordReviewState>

  /** The words of each batch in rank order, batches in order. */
  private readonly batches: Map<number, IndexWord[]>
  private readonly words: Map<string, IndexWord>

  /** What it was made from, for `withLearner`. */
  private readonly source: { entries: VocabularyEntry[]; reviews: WordReviewState[]; words: IndexWord[] }

  constructor(
    readonly learner: LearnerContext,
    words: IndexWord[],
    entries: VocabularyEntry[],
    reviews: WordReviewState[],
  ) {
    this.source = { entries, reviews, words }
    this.entries = new Map(entries.map((entry) => [key(entry.wordId), entry]))
    this.reviews = new Map(reviews.map((review) => [key(review.wordId), review]))
    this.words = new Map(words.map((word) => [key(word.id), word]))
    this.batches = new Map()
    const ranked = words.filter(
      (word): word is IndexWord & { batch: number; rank: number } =>
        word.batch !== null && word.rank !== null,
    )
    for (const word of ranked.sort((a, b) => a.batch - b.batch || a.rank - b.rank)) {
      const batch = this.batches.get(word.batch)
      if (batch) batch.push(word)
      else this.batches.set(word.batch, [word])
    }
  }

  private has(wordId: WordId): boolean {
    return this.entries.has(key(wordId))
  }

  /** In the vocabulary and counting for batch progress: a retired word (#41) no longer counts. */
  private counts(wordId: WordId): boolean {
    const entry = this.entries.get(key(wordId))
    return Boolean(entry && !entry.retired)
  }

  private hides(word: IndexWord): boolean {
    return this.learner.options.hideVulgarAndOffensiveWords && isHiddenWord(word)
  }

  /** The same words, vocabulary and reviews, for the learner with other settings (#88: a lower daily new-word limit), not read again. */
  withLearner(learner: LearnerContext): LearnerState {
    return new LearnerState(learner, this.source.words, this.source.entries, this.source.reviews)
  }

  /** The words of a batch that count for this learner: hidden words left out when they hide them. */
  private countedWords(batch: number): IndexWord[] {
    const words = this.batches.get(batch) ?? []
    return words.filter((word) => !this.hides(word))
  }

  /**
   * The words fed into review today (a UTC day), at most the daily new-word
   * limit. Words already introduced today keep their slots. Then the words the
   * learner added themselves, in the order added; then, on the batch path,
   * the current batch's words in rank order (and the next batch's once it runs
   * out), skipping words already in the vocabulary. Known words take no slot;
   * hidden words are left out when the learner hides them. A visitor gets none.
   *
   * Hand-added words go first: the learner chose them, while the batch path
   * never runs dry and takes what is left. On the exam path (#145) the list
   * words not yet in the vocabulary come before the batch path, most frequent
   * first across the whole list, skipped as the batch path skips its words.
   */
  todaysNewWords(now: Date): NewWord[] {
    if (this.learner.kind === 'visitor') return []

    const limit = this.learner.dailyNewWordLimit
    const dayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    const dayEnd = dayStart + 24 * 60 * 60 * 1000
    const sourceOf = (wordId: WordId): NewWord['source'] => {
      const addedHow = this.entries.get(key(wordId))?.addedHow
      return addedHow === 'batch-path' || addedHow === 'exam-path' ? addedHow : 'vocabulary'
    }

    // A word introduced today and since marked known, retired or removed from
    // the vocabulary (#41), or hidden since the learner turned hiding on,
    // gives its slot back.
    const today: NewWord[] = [...this.reviews.values()]
      .filter((review) => {
        const at = review.introducedAt.getTime()
        const entry = this.entries.get(key(review.wordId))
        return at >= dayStart && at < dayEnd && entry !== undefined && !entry.known && !entry.retired
      })
      .sort((a, b) => a.introducedAt.getTime() - b.introducedAt.getTime())
      .flatMap((review) => {
        const word = this.words.get(key(review.wordId))
        return word && !this.hides(word) ? [{ source: sourceOf(word.id), word }] : []
      })
    let slots = limit - today.length
    if (slots <= 0) return today.slice(0, limit)

    const waiting = [...this.entries.values()]
      .filter((entry) => !entry.known && !entry.retired && !this.reviews.has(key(entry.wordId)))
      .map((entry) => ({ entry, word: this.words.get(key(entry.wordId)) }))
      .filter((item): item is { entry: VocabularyEntry; word: IndexWord } =>
        Boolean(item.word && !this.hides(item.word)),
      )
      .sort(
        (a, b) =>
          a.entry.addedAt.getTime() - b.entry.addedAt.getTime() ||
          (a.word.rank ?? Infinity) - (b.word.rank ?? Infinity),
      )

    for (const { word } of waiting) {
      if (slots === 0) return today
      today.push({ source: sourceOf(word.id), word })
      slots -= 1
    }

    // A word with review cards but no entry was removed (#41): neither path
    // brings it back; added from its page, its cards resume.
    const isNew = (word: IndexWord) => !this.has(word.id) && !this.reviews.has(key(word.id)) && !this.hides(word)

    for (const word of this.examPathWords()) {
      if (slots === 0) return today
      if (!isNew(word)) continue
      today.push({ source: 'exam-path', word })
      slots -= 1
    }

    if (!this.learner.options.batchPath) return today

    const current = this.currentBatch()
    if (current === null) return today
    for (const [batch, words] of this.batches) {
      if (batch < current) continue
      for (const word of words) {
        if (slots === 0) return today
        if (!isNew(word)) continue
        today.push({ source: 'batch-path', word })
        slots -= 1
      }
    }
    return today
  }

  /** The active list words of the exam path, in path order; none without it. */
  private examPathWords(): IndexWord[] {
    if (this.learner.kind === 'visitor' || !this.learner.examPath) return []
    return this.inPathOrder(this.learner.examPath)
  }

  /**
   * The exam path's order (#145): these words, as far as they are active and
   * published, most frequent first (by rank, those without one last).
   */
  inPathOrder(wordIds: readonly WordId[]): IndexWord[] {
    return [...new Set(wordIds.map(key))]
      .flatMap((id) => this.words.get(id) ?? [])
      .sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || Number(a.id) - Number(b.id))
  }

  /** Whether the learner hides this word: vulgar or offensive, with hiding on. */
  hidesWord(wordId: WordId): boolean {
    const word = this.words.get(key(wordId))
    return word !== undefined && this.hides(word)
  }

  /** A learner's progress through every batch, in batch order; nothing for a visitor. */
  batchProgress(): BatchProgress[] | null {
    if (this.learner.kind === 'visitor') return null
    return [...this.batches.keys()].map((batch) => this.progress(batch))
  }

  /** A learner's progress through one batch ("64/100"); null for a visitor or an unknown batch. */
  progressOf(batch: number): BatchProgress | null {
    if (this.learner.kind === 'visitor' || !this.batches.has(batch)) return null
    return this.progress(batch)
  }

  private progress(batch: number): BatchProgress {
    const words = this.countedWords(batch)
    const inVocabulary = words.filter((word) => this.counts(word.id))
    return {
      batch,
      inVocabulary: inVocabulary.length,
      learnt: inVocabulary.filter((word) => this.entryOf(word.id)?.stage === 'learnt').length,
      total: words.length,
    }
  }

  /**
   * The first batch whose words are not all in the vocabulary (retired words
   * don't count); a visitor's is the one they set. Null once every batch is
   * in the vocabulary.
   */
  currentBatch(): number | null {
    if (this.learner.kind === 'visitor') return this.learner.currentBatch

    for (const batch of this.batches.keys()) {
      if (this.countedWords(batch).some((word) => !this.counts(word.id))) return batch
    }
    return null
  }

  /**
   * Whether a word counts as one the learner can read (the grammar path, #39;
   * comprehensible input, #38): in the vocabulary (known words too) and not
   * retired. A visitor reads every word up to their current batch.
   */
  isWithinVocabulary(wordId: WordId): boolean {
    if (this.learner.kind === 'visitor') {
      const batch = this.words.get(key(wordId))?.batch
      return batch !== undefined && batch !== null && batch <= this.learner.currentBatch
    }
    const entry = this.entries.get(key(wordId))
    return Boolean(entry && !entry.retired)
  }

  private known: ReadonlySet<number> | null = null

  /**
   * The ids of the words this learner knows, as comprehensible input (#38)
   * judges sentences: the words `isWithinVocabulary` counts (a learner's
   * vocabulary at any learning stage, known words too, retired words not; a
   * visitor's batches 1 to their current batch).
   */
  knownWordIds(): ReadonlySet<number> {
    this.known ??= new Set(
      this.learner.kind === 'visitor'
        ? [...this.words.values()].filter((word) => this.isWithinVocabulary(word.id)).map((word) => Number(word.id))
        : [...this.entries.values()].filter((entry) => !entry.retired).map((entry) => Number(entry.wordId)),
    )
    return this.known
  }

  /** Coverage seen and learnt (#41); retired words are left out. Null for a visitor (#40 decides theirs). */
  coverage(): Coverage | null {
    if (this.learner.kind === 'visitor') return null
    return coverageOf(
      [...this.entries.values()].map((entry) => ({
        entry,
        stage: learningStageOf(entry, this.reviews.get(key(entry.wordId))),
        word: this.words.get(key(entry.wordId)),
      })),
    )
  }

  /**
   * Per CEFR level, how many of its words are in the vocabulary (the progress
   * view, #40); hidden words left out when the learner hides them, retired
   * words never counting, as batch progress counts.
   */
  cefrLevelShares(): CefrLevelShare[] {
    const words = [...this.words.values()].filter((word) => !this.hides(word))
    return cefrLevelShares(words, (word) => this.counts(word.id))
  }

  /** The vocabulary by learning stage (the progress view, #40); retired words apart. */
  vocabularyByStage(): VocabularyByStage {
    return vocabularyByStage(this.entries.values(), (entry) =>
      learningStageOf(entry, this.reviews.get(key(entry.wordId))),
    )
  }

  /**
   * Whether a word counts for a collocation card (#88) or as a pattern card's
   * noun (#94): in the vocabulary (known words too), not retired, and not
   * hidden from this learner. A collocation card comes up while both its words
   * do, so it retires with either of them.
   */
  pairsWith(wordId: WordId): boolean {
    const entry = this.entries.get(key(wordId))
    const word = this.words.get(key(wordId))
    return Boolean(entry && word && !entry.retired && !this.hides(word))
  }

  /** The words `pairsWith` counts, for finding their pairs and the pattern cards' nouns. */
  pairableWordIds(): WordId[] {
    return [...this.entries.values()].map((entry) => entry.wordId).filter((wordId) => this.pairsWith(wordId))
  }

  /**
   * The words in review whose cards come up, in the order they were
   * introduced into it, then by rank: the order new form cards (#93) take.
   */
  wordsInReview(): WordId[] {
    const rank = (review: WordReviewState) => this.words.get(key(review.wordId))?.rank ?? Infinity
    return [...this.reviews.values()]
      .filter((review) => this.comesUpForReview(review.wordId))
      .sort((a, b) => a.introducedAt.getTime() - b.introducedAt.getTime() || rank(a) - rank(b))
      .map((review) => review.wordId)
  }

  /** Whether the word has been introduced into review (it has review cards). */
  hasReviewCards(wordId: WordId): boolean {
    return this.reviews.has(key(wordId))
  }

  /**
   * Whether a word's review cards come up: it is in the vocabulary, neither
   * known nor retired, and not hidden from this learner.
   */
  comesUpForReview(wordId: WordId): boolean {
    return comesUp(this.learner, this.entries.get(key(wordId)), this.words.get(key(wordId)))
  }

  /** The word's place in the vocabulary, or null when it is not in it. */
  entryOf(wordId: WordId): VocabularyEntryView | null {
    const entry = this.entries.get(key(wordId))
    if (!entry) return null
    return {
      addedAt: entry.addedAt,
      addedHow: entry.addedHow,
      known: entry.known,
      stage: learningStageOf(entry, this.reviews.get(key(wordId))),
    }
  }
}

/**
 * The learning engine (spec #15): one module behind one interface. Content
 * and learner state come through repositories; everything else is pure.
 */
export class LearningEngine {
  constructor(
    private readonly ports: {
      content: ContentIndexPort
      reviews: ReviewStatePort
      vocabulary: VocabularyRepositoryPort
    },
  ) {}

  async load(learner: LearnerContext): Promise<LearnerState> {
    const words = await this.ports.content.findWords()
    if (learner.kind === 'visitor') return new LearnerState(learner, words, [], [])

    const [entries, reviews] = await Promise.all([
      this.ports.vocabulary.findByLearner(learner.id),
      this.ports.reviews.findByLearner(learner.id),
    ])
    return new LearnerState(learner, words, entries, reviews)
  }

  /**
   * Whether one word's review cards come up for a learner (an answer, #41),
   * without loading the whole learner state.
   */
  async comesUpForReview(learner: Extract<LearnerContext, { kind: 'learner' }>, wordId: WordId): Promise<boolean> {
    const [entry, word] = await Promise.all([
      this.ports.vocabulary.findEntry(learner.id, wordId),
      this.ports.content.findWord(wordId),
    ])
    return comesUp(learner, entry, word)
  }

  /**
   * Whether these words all still count for a card (an answer): a collocation
   * card's two (#88), a pattern card's noun (#94); `pairsWith` without
   * loading the whole learner state.
   */
  async allCount(learner: Extract<LearnerContext, { kind: 'learner' }>, wordIds: readonly WordId[]): Promise<boolean> {
    const [entries, words] = await Promise.all([
      Promise.all(wordIds.map((id) => this.ports.vocabulary.findEntry(learner.id, id))),
      Promise.all(wordIds.map((id) => this.ports.content.findWord(id))),
    ])
    return entries.every((entry, index) => {
      const word = words[index]
      if (!entry || !word || entry.retired) return false
      return !(learner.options.hideVulgarAndOffensiveWords && isHiddenWord(word))
    })
  }

  /** One word's place in a learner's vocabulary (a word page), without loading the content index. */
  async entryOf(learnerId: LearnerId, wordId: WordId): Promise<VocabularyEntryView | null> {
    const entry = await this.ports.vocabulary.findEntry(learnerId, wordId)
    if (!entry) return null

    const review = await this.ports.reviews.findByWord(learnerId, wordId)
    return {
      addedAt: entry.addedAt,
      addedHow: entry.addedHow,
      known: entry.known,
      stage: learningStageOf(entry, review),
    }
  }

  /** Where one word of a learner's vocabulary stands in review (a word page, #226); null when there is nothing to say. */
  async reviewStatusOf(
    learner: Pick<Extract<LearnerContext, { kind: 'learner' }>, 'id' | 'options'>,
    wordId: WordId,
  ): Promise<null | WordReviewStatus> {
    const [entry, word, review] = await Promise.all([
      this.ports.vocabulary.findEntry(learner.id, wordId),
      this.ports.content.findWord(wordId),
      this.ports.reviews.findByWord(learner.id, wordId),
    ])
    if (!entry || entry.known) return null
    const comes = comesUp(learner, entry, word)
    // A session makes the cards of its new words as it starts: until one is answered, the word is still to be learnt.
    if (!review || review.reps === 0) return comes ? { kind: 'waiting' } : null
    return { due: comes ? review.due : null, kind: 'scheduled', stage: learningStageOf(entry, review) }
  }

  /**
   * Adds a word from its page, as a word to learn or as a known word.
   * Idempotent: a word already in the vocabulary keeps its entry; "known"
   * only ever turns a word into a known word, never back.
   */
  async addWord(
    learnerId: LearnerId,
    wordId: WordId,
    { known }: { known: boolean },
    now: Date,
  ): Promise<AddWordOutcome> {
    const existing = await this.ports.vocabulary.findEntry(learnerId, wordId)
    if (existing) return this.addedAlready(learnerId, wordId, existing, known)

    try {
      await this.ports.vocabulary.add(learnerId, {
        addedAt: now,
        addedHow: 'added-from-page',
        known,
        retired: false,
        wordId,
      })
    } catch (error) {
      // Two tabs, or a tap sent twice: the other one added the word first. The unique index refused this one.
      const added = await this.ports.vocabulary.findEntry(learnerId, wordId)
      if (!added) throw error
      return this.addedAlready(learnerId, wordId, added, known)
    }
    return 'added'
  }

  private async addedAlready(
    learnerId: LearnerId,
    wordId: WordId,
    existing: { known: boolean },
    known: boolean,
  ): Promise<AddWordOutcome> {
    if (!known || existing.known) return 'already-in-vocabulary'
    await this.ports.vocabulary.markKnown(learnerId, wordId)
    return 'marked-known'
  }

  /**
   * Starting at batch N: every word of batches 1..N−1 becomes a known word
   * (added how: starting batch), in one bulk write. Words already in the
   * vocabulary keep their entry, so a later, higher starting batch only adds
   * the newly covered batches and nothing is ever removed. Hidden words are
   * added too: the learner knows them whether or not they hide them.
   * Resolves to how many words were added.
   */
  async applyStartingBatch(
    learnerId: LearnerId,
    startingBatch: number,
    now: Date,
  ): Promise<number> {
    if (startingBatch <= 1) return 0

    const words = (await this.ports.content.findWords()).filter(
      (word) => word.batch !== null && word.batch < startingBatch,
    )
    if (words.length === 0) return 0

    return this.ports.vocabulary.addMany(
      learnerId,
      words.map((word) => ({
        addedAt: now,
        addedHow: 'starting-batch' as const,
        known: true,
        retired: false,
        wordId: word.id,
      })),
    )
  }
}
