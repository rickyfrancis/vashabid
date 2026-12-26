import type { ReviewCard as StoredReviewCard, Word } from '@payload-types'
import type { PayloadRequest } from 'payload'
import { sql } from '@payloadcms/db-postgres/drizzle'

import { findPublished } from '@/lib/payload'
import { getPayloadClient } from '@/lib/payload/getPayload'
import type { ActingLearner } from './repository'
import { formCardTypes, isFormCardType, isWordCardType } from './review-types'
import type {
  CardFacts,
  CardFactsPort,
  GappedWord,
  MistakeContent,
  NewReviewCard,
  NextPatternWords,
  PatternWords,
  RecordedAnswer,
  ReviewCard,
  ReviewCardId,
  ReviewCardRepositoryPort,
  ReviewCardType,
  SentenceShown,
} from './review-types'
import type { ReviewRating, SchedulerCardState, SchedulerState } from './scheduler'
import type { LearnerId, WordId, WordReviewSchedule, WordReviewState } from './types'

interface DrizzleExecutor {
  execute(query: unknown): Promise<{ rowCount?: number | null; rows?: unknown[] }>
}

interface TransactionalDatabase {
  beginTransaction(): Promise<null | number | string>
  commitTransaction(id: number | string): Promise<void>
  drizzle: DrizzleExecutor
  rollbackTransaction(id: number | string): Promise<void>
}

type StoredCard = Pick<
  StoredReviewCard,
  | 'adjective'
  | 'cardType'
  | 'createdAt'
  | 'difficulty'
  | 'due'
  | 'elapsedDays'
  | 'gapped'
  | 'id'
  | 'lapses'
  | 'lastExample'
  | 'lastRating'
  | 'known'
  | 'lastReview'
  | 'learningStep'
  | 'mistake'
  | 'noun'
  | 'partner'
  | 'pattern'
  | 'phrase'
  | 'question'
  | 'reps'
  | 'scheduledDays'
  | 'stability'
  | 'state'
  | 'word'
>

const cardFields = {
  adjective: true,
  cardType: true,
  createdAt: true,
  difficulty: true,
  due: true,
  elapsedDays: true,
  gapped: true,
  known: true,
  lapses: true,
  lastExample: true,
  lastRating: true,
  lastReview: true,
  learningStep: true,
  mistake: { better: true, passage: true, source: true, topic: true, whyEnglish: true, whyGerman: true },
  noun: true,
  partner: true,
  pattern: true,
  phrase: true,
  question: true,
  reps: true,
  scheduledDays: true,
  stability: true,
  state: true,
  word: true,
} as const

const idOf = (value: number | string | { id: number | string }) =>
  typeof value === 'object' ? value.id : value

const idOrNull = (value: null | number | string | undefined | { id: number | string }) =>
  value === null || value === undefined ? null : idOf(value)

/** What a card is shown for: its word; a pattern card's noun (#94); a phrase card's exam phrase, a mistake card itself (#147). */
function subjectOf(document: StoredCard): number | string {
  if (document.cardType === 'pattern') return idOf(document.noun as number)
  if (document.cardType === 'phrase') return idOf(document.phrase as number)
  if (document.cardType === 'question') return idOf(document.question as number)
  if (document.cardType === 'mistake') return document.id
  return idOf(document.word as number)
}

function mistakeOf({ mistake }: StoredCard): MistakeContent {
  return {
    better: mistake?.better ?? '',
    passage: mistake?.passage ?? '',
    source: mistake?.source ?? '',
    topic: mistake?.topic == null ? null : Number(idOf(mistake.topic as number)),
    why: { english: mistake?.whyEnglish ?? '', german: mistake?.whyGerman ?? '' },
  }
}

function toCard(document: StoredCard): ReviewCard {
  const isPattern = document.cardType === 'pattern'
  return {
    ...(document.cardType === 'mistake' ? { mistake: mistakeOf(document) } : {}),
    ...(document.cardType === 'question' ? { known: document.known === true } : {}),
    ...(isPattern ? { pattern: document.pattern } : {}),
    ...(document.adjective == null ? {} : { adjectiveId: idOf(document.adjective as number) }),
    ...(document.cardType === 'collocation'
      ? { gapped: (document.gapped ?? null) as GappedWord | null, partnerId: idOrNull(document.partner as number) }
      : {}),
    // The sentence a meaning card showed (#88); not read where the select left it out.
    ...(document.lastExample === undefined ? {} : { lastExample: idOrNull(document.lastExample as number) }),
    ...(document.lastRating === undefined ? {} : { lastRating: (document.lastRating ?? null) as ReviewRating | null }),
    cardType: document.cardType as ReviewCardType,
    createdAt: new Date(document.createdAt),
    id: document.id,
    scheduling: {
      difficulty: Number(document.difficulty),
      due: new Date(document.due),
      elapsedDays: Number(document.elapsedDays),
      lapses: Number(document.lapses),
      lastReview: document.lastReview ? new Date(document.lastReview) : null,
      learningStep: Number(document.learningStep),
      reps: Number(document.reps),
      scheduledDays: Number(document.scheduledDays),
      stability: Number(document.stability),
      state: document.state as SchedulerCardState,
    },
    // The database makes sure each card has its subject.
    wordId: subjectOf(document),
  }
}

/** A scheduling state as the collections store it (dates as ISO strings). */
function stored(state: SchedulerState) {
  return {
    difficulty: state.difficulty,
    due: state.due.toISOString(),
    elapsedDays: state.elapsedDays,
    lapses: state.lapses,
    lastReview: state.lastReview ? state.lastReview.toISOString() : null,
    learningStep: state.learningStep,
    reps: state.reps,
    scheduledDays: state.scheduledDays,
    stability: state.stability,
    state: state.state,
  }
}

/** Thrown inside the answer's transaction to roll it back when the card moved on. */
class CardMovedOn extends Error {}

/**
 * The review cards and review log in Payload, for one signed-in learner, like
 * `PayloadVocabularyRepository`. Reads and the answer go through the Local
 * API under the learner's own access (the collections stamp the owner); the
 * per-word review state and the bulk making of cards are one SQL statement
 * each, for the same learner only.
 */
export class PayloadReviewCards implements ReviewCardRepositoryPort {
  constructor(
    private readonly user: ActingLearner,
    private readonly payload = getPayloadClient,
  ) {}

  private own(learnerId: LearnerId): void {
    if (String(learnerId) !== String(this.user.id)) {
      throw new Error("Refusing to touch another learner's review cards")
    }
  }

  private async database(): Promise<TransactionalDatabase> {
    const payload = await this.payload()
    return payload.db as unknown as TransactionalDatabase
  }

  /** Each word's review state: introduced with its first card, at the lowest stability of its card set (collocation and form cards don't count). */
  async findByLearner(learnerId: LearnerId): Promise<WordReviewState[]> {
    this.own(learnerId)
    const { drizzle } = await this.database()
    const result = await drizzle.execute(sql`
      SELECT "word_id", min("created_at") AS introduced_at, min("stability") AS stability
      FROM "review_cards"
      WHERE "learner_id" = ${Number(learnerId)} AND "card_type" IN ('meaning', 'gender-and-plural', 'principal-parts')
      GROUP BY "word_id"
    `)
    type Row = { introduced_at: Date | string; stability: number | string; word_id: number }
    return ((result.rows ?? []) as Row[]).map((row) => ({
      introducedAt: new Date(row.introduced_at),
      stabilityDays: Number(row.stability),
      wordId: Number(row.word_id),
    }))
  }

  /** `findByLearner` for one word, with the earliest due date of the same cards. */
  async findByWord(learnerId: LearnerId, wordId: WordId): Promise<WordReviewSchedule | null> {
    this.own(learnerId)
    const { drizzle } = await this.database()
    const result = await drizzle.execute(sql`
      SELECT min("due") AS due, max("reps") AS reps, min("created_at") AS introduced_at, min("stability") AS stability
      FROM "review_cards"
      WHERE "learner_id" = ${Number(learnerId)} AND "word_id" = ${Number(wordId)}
        AND "card_type" IN ('meaning', 'gender-and-plural', 'principal-parts')
      GROUP BY "word_id"
    `)
    type Row = { due: Date | string; introduced_at: Date | string; reps: number | string; stability: number | string }
    const [row] = (result.rows ?? []) as Row[]
    if (!row) return null
    return {
      due: new Date(row.due),
      introducedAt: new Date(row.introduced_at),
      reps: Number(row.reps),
      stabilityDays: Number(row.stability),
      wordId: Number(wordId),
    }
  }

  async findDue(learnerId: LearnerId, now: Date): Promise<ReviewCard[]> {
    this.own(learnerId)
    const payload = await this.payload()
    const { docs } = await payload.find({
      collection: 'review-cards',
      depth: 0,
      overrideAccess: false,
      pagination: false,
      select: cardFields,
      sort: ['due', 'id'],
      user: this.user as never,
      where: { and: [{ learner: { equals: learnerId } }, { due: { less_than_equal: now.toISOString() } }] },
    })
    return (docs as StoredCard[]).map(toCard)
  }

  async findCard(learnerId: LearnerId, cardId: ReviewCardId): Promise<ReviewCard | null> {
    this.own(learnerId)
    const payload = await this.payload()
    const { docs } = await payload.find({
      collection: 'review-cards',
      depth: 0,
      limit: 1,
      overrideAccess: false,
      select: cardFields,
      user: this.user as never,
      where: { and: [{ id: { equals: cardId } }, { learner: { equals: learnerId } }] },
    })
    const document = docs[0] as StoredCard | undefined
    return document ? toCard(document) : null
  }

  async findCardTypes(
    learnerId: LearnerId,
    wordIds: readonly WordId[],
  ): Promise<{ cardType: ReviewCardType; wordId: WordId }[]> {
    this.own(learnerId)
    if (wordIds.length === 0) return []
    const payload = await this.payload()
    const { docs } = await payload.find({
      collection: 'review-cards',
      depth: 0,
      overrideAccess: false,
      pagination: false,
      select: { cardType: true, word: true },
      user: this.user as never,
      where: { and: [{ learner: { equals: learnerId } }, { word: { in: [...wordIds] } }] },
    })
    // A collocation card is about a pair (#88), and a form card comes within its daily limit (#93): neither is in a
    // word's card set. A pattern card (#94) has no word, so it isn't read.
    const wordCards = (docs as Pick<StoredCard, 'cardType' | 'word'>[]).filter((document) =>
      isWordCardType(document.cardType as ReviewCardType),
    )
    return wordCards.map((document) => ({
      cardType: document.cardType as ReviewCardType,
      wordId: idOf(document.word as number),
    }))
  }

  /** The learner's collocation cards (#88), due or not. */
  async findCollocationCards(learnerId: LearnerId): Promise<ReviewCard[]> {
    return this.findCardsOfTypes(learnerId, ['collocation'])
  }

  /** The learner's form cards (#93) and pattern cards (#94), due or not, in one query. */
  async findFormCards(learnerId: LearnerId): Promise<ReviewCard[]> {
    return this.findCardsOfTypes(learnerId, formCardTypes)
  }

  private async findCardsOfTypes(learnerId: LearnerId, cardTypes: readonly ReviewCardType[]): Promise<ReviewCard[]> {
    this.own(learnerId)
    const payload = await this.payload()
    const { docs } = await payload.find({
      collection: 'review-cards',
      depth: 0,
      overrideAccess: false,
      pagination: false,
      select: cardFields,
      sort: ['createdAt', 'id'],
      user: this.user as never,
      where: { and: [{ learner: { equals: learnerId } }, { cardType: { in: [...cardTypes] } }] },
    })
    return (docs as StoredCard[]).map(toCard)
  }

  /** The learner's phrase cards (#147), due or not. */
  async findPhraseCards(learnerId: LearnerId): Promise<ReviewCard[]> {
    return this.findCardsOfTypes(learnerId, ['phrase'])
  }

  /** Brings a phrase card forward to `now` (#195): one statement, only a card that is due later. */
  async makePhraseCardDue(learnerId: LearnerId, phraseId: number, now: Date): Promise<void> {
    this.own(learnerId)
    const { drizzle } = await this.database()
    await drizzle.execute(sql`
      UPDATE "review_cards" SET "due" = ${now.toISOString()}::timestamptz, "updated_at" = now()
      WHERE "learner_id" = ${Number(learnerId)} AND "phrase_id" = ${phraseId} AND "due" > ${now.toISOString()}::timestamptz
    `)
  }

  /** The learner's question cards (#152), due or not, known or not. */
  async findQuestionCards(learnerId: LearnerId): Promise<ReviewCard[]> {
    return this.findCardsOfTypes(learnerId, ['question'])
  }

  /** Every sentence shown on the learner's answers since `since`, from their review log (#88: the sibling rule). */
  async findSentencesShownSince(learnerId: LearnerId, since: Date): Promise<SentenceShown[]> {
    this.own(learnerId)
    const payload = await this.payload()
    const { docs } = await payload.find({
      collection: 'review-logs',
      depth: 0,
      overrideAccess: false,
      pagination: false,
      select: { card: true, example: true },
      sort: ['reviewedAt', 'id'],
      user: this.user as never,
      where: {
        and: [
          { learner: { equals: learnerId } },
          { reviewedAt: { greater_than_equal: since.toISOString() } },
          { example: { exists: true } },
        ],
      },
    })
    return (docs as { card: number | { id: number }; example?: null | number | { id: number } }[]).flatMap((entry) =>
      entry.example == null ? [] : [{ cardId: idOf(entry.card), example: idOf(entry.example) }],
    )
  }

  /**
   * One `INSERT … SELECT … ON CONFLICT DO NOTHING` for the cards about a
   * word, one for collocation cards, one for form cards, one for pattern
   * cards: the partial unique indexes (learner, word and card type; learner
   * and pair; learner and pattern) skip the cards the learner has, so two sessions started at once never make a card twice.
   */
  async addMany(learnerId: LearnerId, cards: NewReviewCard[]): Promise<number> {
    this.own(learnerId)
    const wordCards = cards.filter((card) => isWordCardType(card.cardType))
    const pairCards = cards.filter((card) => card.cardType === 'collocation')
    const patternCards = cards.filter((card) => card.cardType === 'pattern')
    const formCards = cards.filter((card) => isFormCardType(card.cardType) && card.cardType !== 'pattern')
    const phraseCards = cards.filter((card) => card.cardType === 'phrase')
    const mistakeCards = cards.filter((card) => card.cardType === 'mistake')
    const questionCards = cards.filter((card) => card.cardType === 'question')
    return (
      (await this.insert(learnerId, wordCards, 'word')) +
      (await this.insert(learnerId, pairCards, 'pair')) +
      (await this.insert(learnerId, formCards, 'form')) +
      (await this.insert(learnerId, patternCards, 'pattern')) +
      (await this.insertExamCards(learnerId, phraseCards, mistakeCards, questionCards))
    )
  }

  /**
   * Phrase cards and mistake cards (#147) and question cards (#152), each one `INSERT … ON CONFLICT DO NOTHING` on its
   * partial unique index (learner and phrase; learner and the correction's source; learner and question).
   */
  private async insertExamCards(
    learnerId: LearnerId,
    phraseCards: NewReviewCard[],
    mistakeCards: NewReviewCard[],
    questionCards: NewReviewCard[] = [],
  ): Promise<number> {
    const { drizzle } = await this.database()
    const scheduling = (card: NewReviewCard) => ({
      created_at: card.createdAt.toISOString(),
      difficulty: card.scheduling.difficulty,
      due: card.scheduling.due.toISOString(),
      elapsed_days: card.scheduling.elapsedDays,
      lapses: card.scheduling.lapses,
      last_review: card.scheduling.lastReview?.toISOString() ?? null,
      learning_step: card.scheduling.learningStep,
      reps: card.scheduling.reps,
      scheduled_days: card.scheduling.scheduledDays,
      stability: card.scheduling.stability,
      state: card.scheduling.state,
    })
    const columns = sql`"due", "state", "last_review", "stability", "difficulty", "elapsed_days", "scheduled_days", "reps", "lapses", "learning_step", "created_at", "updated_at"`
    const values = sql`card.due, card.state::"enum_review_cards_state", card.last_review, card.stability, card.difficulty, card.elapsed_days,
      card.scheduled_days, card.reps, card.lapses, card.learning_step, card.created_at, card.created_at`
    const types = sql`due timestamptz, state text, last_review timestamptz, stability numeric, difficulty numeric, elapsed_days numeric,
      scheduled_days numeric, reps numeric, lapses numeric, learning_step numeric, created_at timestamptz`
    let made = 0
    if (phraseCards.length > 0) {
      const rows = JSON.stringify(phraseCards.map((card) => ({ ...scheduling(card), phrase_id: Number(card.wordId) })))
      const result = await drizzle.execute(sql`
        INSERT INTO "review_cards" ("learner_id", "phrase_id", "card_type", ${columns})
        SELECT ${Number(learnerId)}, card.phrase_id, 'phrase'::"enum_review_cards_card_type", ${values}
        FROM jsonb_to_recordset(${rows}::jsonb) AS card(phrase_id integer, ${types})
        ON CONFLICT ("learner_id", "phrase_id") WHERE "phrase_id" IS NOT NULL DO NOTHING
      `)
      made += result.rowCount ?? 0
    }
    if (questionCards.length > 0) {
      const rows = JSON.stringify(questionCards.map((card) => ({ ...scheduling(card), question_id: Number(card.wordId) })))
      const result = await drizzle.execute(sql`
        INSERT INTO "review_cards" ("learner_id", "question_id", "card_type", ${columns})
        SELECT ${Number(learnerId)}, card.question_id, 'question'::"enum_review_cards_card_type", ${values}
        FROM jsonb_to_recordset(${rows}::jsonb) AS card(question_id integer, ${types})
        ON CONFLICT ("learner_id", "question_id") WHERE "question_id" IS NOT NULL DO NOTHING
      `)
      made += result.rowCount ?? 0
    }
    if (mistakeCards.length > 0) {
      const rows = JSON.stringify(
        mistakeCards.map((card) => ({
          ...scheduling(card),
          better: card.mistake?.better,
          passage: card.mistake?.passage,
          source: card.mistake?.source,
          topic_id: card.mistake?.topic ?? null,
          why_english: card.mistake?.why.english ?? null,
          why_german: card.mistake?.why.german ?? null,
        })),
      )
      const result = await drizzle.execute(sql`
        INSERT INTO "review_cards" ("learner_id", "mistake_source", "mistake_passage", "mistake_better", "mistake_why_english",
          "mistake_why_german", "mistake_topic_id", "card_type", ${columns})
        SELECT ${Number(learnerId)}, card.source, card.passage, card.better, card.why_english, card.why_german, card.topic_id,
          'mistake'::"enum_review_cards_card_type", ${values}
        FROM jsonb_to_recordset(${rows}::jsonb) AS card(source text, passage text, better text, why_english text, why_german text,
          topic_id integer, ${types})
        ON CONFLICT ("learner_id", "mistake_source") WHERE "mistake_source" IS NOT NULL DO NOTHING
      `)
      made += result.rowCount ?? 0
    }
    return made
  }

  private async insert(learnerId: LearnerId, cards: NewReviewCard[], kind: 'form' | 'pair' | 'pattern' | 'word'): Promise<number> {
    if (cards.length === 0) return 0

    const { drizzle } = await this.database()
    // One JSON parameter: drizzle would expand a JS array into one parameter per element.
    const rows = JSON.stringify(
      cards.map((card) => ({
        card_type: card.cardType,
        created_at: card.createdAt.toISOString(),
        difficulty: card.scheduling.difficulty,
        due: card.scheduling.due.toISOString(),
        elapsed_days: card.scheduling.elapsedDays,
        lapses: card.scheduling.lapses,
        last_review: card.scheduling.lastReview?.toISOString() ?? null,
        learning_step: card.scheduling.learningStep,
        reps: card.scheduling.reps,
        scheduled_days: card.scheduling.scheduledDays,
        stability: card.scheduling.stability,
        state: card.scheduling.state,
        word_id: Number(card.wordId),
        ...(kind === 'pair' ? { gapped: card.gapped ?? null, partner_id: Number(card.partnerId) } : {}),
        ...(kind === 'pattern' ? { adjective_id: card.adjectiveId == null ? null : Number(card.adjectiveId), noun_id: Number(card.wordId), pattern: card.pattern, word_id: null } : {}),
      })),
    )

    if (kind === 'pair') {
      const result = await drizzle.execute(sql`
        INSERT INTO "review_cards" (
          "learner_id", "word_id", "partner_id", "gapped", "card_type", "due", "state", "last_review",
          "stability", "difficulty", "elapsed_days", "scheduled_days", "reps", "lapses", "learning_step",
          "created_at", "updated_at"
        )
        SELECT ${Number(learnerId)}, card.word_id, card.partner_id, card.gapped::"enum_review_cards_gapped",
          'collocation'::"enum_review_cards_card_type", card.due, card.state::"enum_review_cards_state",
          card.last_review, card.stability, card.difficulty, card.elapsed_days, card.scheduled_days, card.reps,
          card.lapses, card.learning_step, card.created_at, card.created_at
        FROM jsonb_to_recordset(${rows}::jsonb) AS card(
          word_id integer, partner_id integer, gapped text, due timestamptz, state text, last_review timestamptz,
          stability numeric, difficulty numeric, elapsed_days numeric, scheduled_days numeric,
          reps numeric, lapses numeric, learning_step numeric, created_at timestamptz
        )
        ON CONFLICT ("learner_id", "word_id", "partner_id") WHERE "card_type" NOT IN ('meaning', 'gender-and-plural', 'principal-parts') DO NOTHING
      `)
      return result.rowCount ?? 0
    }

    if (kind === 'pattern') {
      const result = await drizzle.execute(sql`
        INSERT INTO "review_cards" (
          "learner_id", "pattern", "noun_id", "adjective_id", "card_type", "due", "state", "last_review", "stability",
          "difficulty", "elapsed_days", "scheduled_days", "reps", "lapses", "learning_step", "created_at", "updated_at"
        )
        SELECT ${Number(learnerId)}, card.pattern, card.noun_id, card.adjective_id, 'pattern'::"enum_review_cards_card_type",
          card.due, card.state::"enum_review_cards_state", card.last_review, card.stability, card.difficulty,
          card.elapsed_days, card.scheduled_days, card.reps, card.lapses, card.learning_step, card.created_at, card.created_at
        FROM jsonb_to_recordset(${rows}::jsonb) AS card(
          pattern text, noun_id integer, adjective_id integer, due timestamptz, state text, last_review timestamptz,
          stability numeric, difficulty numeric, elapsed_days numeric, scheduled_days numeric,
          reps numeric, lapses numeric, learning_step numeric, created_at timestamptz
        )
        ON CONFLICT ("learner_id", "pattern") WHERE "pattern" IS NOT NULL DO NOTHING
      `)
      return result.rowCount ?? 0
    }

    // Written exactly as the partial unique indexes' predicates (`collections/schema-indexes.ts`).
    const skipExisting =
      kind === 'form'
        ? sql`ON CONFLICT ("learner_id", "word_id", "card_type") WHERE "card_type" NOT IN ('meaning', 'gender-and-plural', 'principal-parts', 'collocation') DO NOTHING`
        : sql`ON CONFLICT ("learner_id", "word_id", "card_type") WHERE "card_type" IN ('meaning', 'gender-and-plural', 'principal-parts') DO NOTHING`
    const result = await drizzle.execute(sql`
      INSERT INTO "review_cards" (
        "learner_id", "word_id", "card_type", "due", "state", "last_review", "stability",
        "difficulty", "elapsed_days", "scheduled_days", "reps", "lapses", "learning_step",
        "created_at", "updated_at"
      )
      SELECT ${Number(learnerId)}, card.word_id, card.card_type::"enum_review_cards_card_type",
        card.due, card.state::"enum_review_cards_state", card.last_review, card.stability,
        card.difficulty, card.elapsed_days, card.scheduled_days, card.reps, card.lapses,
        card.learning_step, card.created_at, card.created_at
      FROM jsonb_to_recordset(${rows}::jsonb) AS card(
        word_id integer, card_type text, due timestamptz, state text, last_review timestamptz,
        stability numeric, difficulty numeric, elapsed_days numeric, scheduled_days numeric,
        reps numeric, lapses numeric, learning_step numeric, created_at timestamptz
      )
      ${skipExisting}
    `)
    return result.rowCount ?? 0
  }

  /**
   * One `UPDATE` that changes only the cards still as they were read. The
   * second of two sessions waits for the first, then changes nothing; the
   * words are read after it, so both ask with the same.
   */
  async setPatternWords(learnerId: LearnerId, next: readonly NextPatternWords[]): Promise<Map<ReviewCardId, PatternWords>> {
    this.own(learnerId)
    if (next.length === 0) return new Map()
    const { drizzle } = await this.database()
    const rows = JSON.stringify(
      next.map(({ adjectiveId, card, wordId }) => ({
        adjective_id: card.adjectiveId == null ? null : Number(card.adjectiveId),
        id: Number(card.id),
        last_rating: card.lastRating ?? null,
        next_adjective_id: adjectiveId == null ? null : Number(adjectiveId),
        next_id: Number(wordId),
        noun_id: Number(card.wordId),
        reps: card.scheduling.reps,
      })),
    )
    await drizzle.execute(sql`
      UPDATE "review_cards" AS card
      SET "noun_id" = next.next_id, "adjective_id" = next.next_adjective_id, "last_rating" = NULL, "updated_at" = now()
      FROM jsonb_to_recordset(${rows}::jsonb) AS next(
        id integer, last_rating text, next_id integer, next_adjective_id integer, noun_id integer, adjective_id integer, reps numeric
      )
      WHERE card."id" = next.id AND card."learner_id" = ${Number(learnerId)} AND card."pattern" IS NOT NULL
        AND card."noun_id" = next.noun_id AND card."adjective_id" IS NOT DISTINCT FROM next.adjective_id
        AND card."reps" = next.reps AND card."last_rating"::text IS NOT DISTINCT FROM next.last_rating
    `)
    const result = await drizzle.execute(sql`
      SELECT "id", "noun_id", "adjective_id" FROM "review_cards"
      WHERE "learner_id" = ${Number(learnerId)} AND "pattern" IS NOT NULL
        AND "id" IN (SELECT jsonb_array_elements_text(${JSON.stringify(next.map(({ card }) => Number(card.id)))}::jsonb)::integer)
    `)
    type Row = { adjective_id: null | number; id: number; noun_id: number }
    return new Map(((result.rows ?? []) as Row[]).map((row) => [row.id, { adjectiveId: row.adjective_id, wordId: row.noun_id }]))
  }

  async findAnsweredRight(learnerId: LearnerId, cardIds: readonly ReviewCardId[]): Promise<ReviewCardId[]> {
    this.own(learnerId)
    if (cardIds.length === 0) return []
    const { drizzle } = await this.database()
    const result = await drizzle.execute(sql`
      SELECT DISTINCT "card_id" FROM "review_logs"
      WHERE "learner_id" = ${Number(learnerId)} AND "rating" <> 'again'
        AND "card_id" IN (SELECT jsonb_array_elements_text(${JSON.stringify(cardIds.map(Number))}::jsonb)::integer)
    `)
    return ((result.rows ?? []) as { card_id: number }[]).map((row) => row.card_id)
  }

  /**
   * The log entry first, then the card's new state, in one transaction. The
   * log's unique card + review number index makes a second submit of the
   * same answer wait for the first and then fail, so it rolls back whole; the
   * card is only moved on from the state the answer was given in.
   */
  async recordAnswer(
    learnerId: LearnerId,
    answer: RecordedAnswer,
  ): Promise<'already-recorded' | 'recorded'> {
    this.own(learnerId)
    const payload = await this.payload()
    const db = payload.db as unknown as TransactionalDatabase
    const transactionID = await db.beginTransaction()
    const req = { transactionID, user: this.user } as unknown as Partial<PayloadRequest>
    const reviewNumber = answer.before.reps + 1

    try {
      await payload.create({
        collection: 'review-logs',
        data: {
          after: stored(answer.after),
          before: stored(answer.before),
          card: answer.cardId,
          rating: answer.rating,
          reviewNumber,
          reviewedAt: answer.reviewedAt.toISOString(),
          // The sentence the card showed (#88: the sibling rule reads the day's).
          ...(answer.example === undefined || answer.example === null ? {} : { example: Number(answer.example) }),
          // Set from the card by `requireOwnCard`; the learner is stamped by `forceReviewOwner`.
          ...(answer.subject === 'phrase'
            ? { phrase: 0 }
            : answer.subject === 'question'
              ? { question: 0 }
              : answer.subject === 'mistake'
              ? { mistake: 'from the card' }
              : answer.pattern === undefined
                ? { word: 0 }
                : { noun: 0, pattern: answer.pattern }),
          ...(answer.adjectiveId === undefined ? {} : { adjective: 0 }),
        } as never,
        overrideAccess: false,
        req,
        user: this.user as never,
      })
      const { docs, errors } = await payload.update({
        collection: 'review-cards',
        // The sentence a meaning card showed, with shared-sentence cards on (#88).
        data: {
          ...stored(answer.after),
          ...(answer.example === undefined
            ? {}
            : { lastExample: answer.example === null ? null : Number(answer.example), lastRating: answer.rating }),
          // A pattern card (#94) asks with another noun after a right answer.
          ...(answer.pattern === undefined ? {} : { lastRating: answer.rating }),
          // "I know this" on a question card (#152).
          ...(answer.known ? { known: true } : {}),
        },
        overrideAccess: false,
        req,
        user: this.user as never,
        // Still in the state the answer was given in, and still on the word it
        // was shown for: a move since (#41) matches nothing, and the log entry
        // made above rolls back with it. A pattern card the same, with its noun and adjective.
        where: {
          and: [
            { id: { equals: answer.cardId } },
            { reps: { equals: answer.before.reps } },
            { [answer.subject === 'phrase' || answer.subject === 'question' ? answer.subject : answer.subject === 'mistake' ? 'id' : answer.pattern === undefined ? 'word' : 'noun']: { equals: answer.wordId } },
            ...(answer.adjectiveId === undefined ? [] : [{ adjective: { equals: answer.adjectiveId } }]),
          ],
        },
      })
      // A bulk update reports a failed row in `errors` rather than throwing;
      // only an empty result without errors means the card moved on.
      if (errors.length > 0) {
        throw new Error(`The review card could not be updated: ${errors.map((error) => error.message).join('; ')}`)
      }
      if (docs.length === 0) throw new CardMovedOn()
      if (transactionID !== null) await db.commitTransaction(transactionID)
      return 'recorded'
    } catch (error) {
      if (transactionID !== null) await db.rollbackTransaction(transactionID)
      if (error instanceof CardMovedOn) return 'already-recorded'
      if (await this.logged(answer.cardId, reviewNumber)) return 'already-recorded'
      throw error
    }
  }

  private async logged(cardId: ReviewCardId, reviewNumber: number): Promise<boolean> {
    const payload = await this.payload()
    const { docs } = await payload.find({
      collection: 'review-logs',
      depth: 0,
      limit: 1,
      overrideAccess: false,
      select: { reviewNumber: true },
      user: this.user as never,
      where: { and: [{ card: { equals: cardId } }, { reviewNumber: { equals: reviewNumber } }] },
    })
    return docs.length > 0
  }
}

type FactsDocument = Pick<Word, 'gender' | 'id' | 'noun' | 'pluralForm' | 'verb' | 'wordType'>

/** What decides a word's card types, read as the public sees the word. */
export class PayloadCardFacts implements CardFactsPort {
  constructor(private readonly find = findPublished) {}

  async findCardFacts(wordIds: readonly WordId[]): Promise<CardFacts[]> {
    if (wordIds.length === 0) return []
    const { docs } = await this.find('words', {
      depth: 0,
      pagination: false,
      select: {
        gender: true,
        noun: { pluralOnly: true, singularOnly: true },
        pluralForm: true,
        verb: { irregular: true, partizip2: true, praeteritum: true, verbType: true },
        wordType: true,
      },
      where: { id: { in: [...wordIds] } },
    })

    const text = (value: null | string | undefined) => (value && value.trim() !== '' ? value.trim() : null)
    return (docs as FactsDocument[]).map((word) => ({
      gender: word.gender ?? null,
      irregular: word.verb?.irregular === true,
      partizip2: text(word.verb?.partizip2),
      plural: text(word.pluralForm),
      pluralOnly: word.noun?.pluralOnly === true,
      praeteritum: text(word.verb?.praeteritum),
      singularOnly: word.noun?.singularOnly === true,
      verbType: word.verb?.verbType ?? null,
      wordId: word.id,
      wordType: word.wordType,
    }))
  }
}
