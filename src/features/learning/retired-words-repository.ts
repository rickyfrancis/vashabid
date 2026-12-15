import type { Vocabulary, Word } from '@payload-types'
import { sql } from '@payloadcms/db-postgres/drizzle'

import { findPublished } from '@/lib/payload'
import { getPayloadClient } from '@/lib/payload/getPayload'
import type { ActingLearner } from './repository'
import type {
  RetiredWordMove,
  RetiredWordsRepositoryPort,
  WordIdentity,
  WordLookupPort,
} from './retired-words'
import type { AddedHow, LearnerId, VocabularyEntry, WordId } from './types'

interface DrizzleExecutor {
  execute(query: unknown): Promise<{ rows?: unknown[] }>
}

type StoredEntry = Pick<Vocabulary, 'addedAt' | 'addedHow' | 'known' | 'retired' | 'word'> & { id: number }

const idOf = (value: number | string | { id: number | string }) => (typeof value === 'object' ? value.id : value)

/**
 * A learner's retired words in Payload, for one signed-in learner (refusing
 * any other id), like `PayloadVocabularyRepository`. Reading and removing go
 * through the Local API under the learner's own access (a learner deletes
 * only their own retired entries); moving is one SQL statement, so it
 * happens whole or not at all.
 */
export class PayloadRetiredWords implements RetiredWordsRepositoryPort {
  constructor(
    private readonly user: ActingLearner,
    private readonly payload = getPayloadClient,
  ) {}

  private own(learnerId: LearnerId): void {
    if (String(learnerId) !== String(this.user.id)) {
      throw new Error("Refusing to touch another learner's vocabulary")
    }
  }

  async findRetired(learnerId: LearnerId): Promise<VocabularyEntry[]> {
    this.own(learnerId)
    const payload = await this.payload()
    const { docs } = await payload.find({
      collection: 'vocabulary',
      depth: 0,
      overrideAccess: false,
      pagination: false,
      select: { addedAt: true, addedHow: true, known: true, retired: true, word: true },
      user: this.user as never,
      where: { and: [{ learner: { equals: learnerId } }, { retired: { equals: true } }] },
    })
    return (docs as StoredEntry[]).map((document) => ({
      addedAt: new Date(document.addedAt),
      addedHow: document.addedHow as AddedHow,
      known: document.known === true,
      retired: document.retired === true,
      wordId: idOf(document.word),
    }))
  }

  async removeRetired(learnerId: LearnerId, wordId: WordId): Promise<boolean> {
    this.own(learnerId)
    const payload = await this.payload()
    const { docs } = await payload.delete({
      collection: 'vocabulary',
      depth: 0,
      overrideAccess: false,
      user: this.user as never,
      where: { and: [{ learner: { equals: learnerId } }, { word: { equals: wordId } }, { retired: { equals: true } }] },
    })
    return docs.length > 0
  }

  /**
   * One statement, so a move is whole or nothing: the retired entry is
   * deleted (only if it is still retired: a double submit finds nothing and
   * changes nothing), the successor is inserted as the retired entry was
   * unless the learner has it, and the retired word's cards of the successor's
   * card types move over, except a type the learner has for the successor; so
   * does the learner's memory hook (#86), unless the successor has one.
   * The review log is not touched. Card types go in as one JSON parameter.
   */
  async moveToSuccessor(learnerId: LearnerId, { cardTypes, from, to }: RetiredWordMove): Promise<boolean> {
    this.own(learnerId)
    const payload = await this.payload()
    const db = (payload.db as unknown as { drizzle: DrizzleExecutor }).drizzle
    const learner = Number(learnerId)
    const types = JSON.stringify(cardTypes)

    const result = await db.execute(sql`
      WITH removed AS (
        DELETE FROM "vocabulary"
        WHERE "learner_id" = ${learner} AND "word_id" = ${Number(from)} AND "retired" = true
        RETURNING "added_how", "known", "added_at"
      ), added AS (
        INSERT INTO "vocabulary" ("learner_id", "word_id", "added_how", "known", "retired", "added_at")
        SELECT ${learner}, ${Number(to)}, removed."added_how", removed."known", false, removed."added_at"
        FROM removed
        ON CONFLICT ("learner_id", "word_id") DO NOTHING
      ), moved AS (
        UPDATE "review_cards" AS card SET "word_id" = ${Number(to)}, "updated_at" = now()
        WHERE EXISTS (SELECT 1 FROM removed)
          AND card."learner_id" = ${learner}
          AND card."word_id" = ${Number(from)}
          AND card."card_type"::text IN (SELECT jsonb_array_elements_text(${types}::jsonb))
          AND NOT EXISTS (
            SELECT 1 FROM "review_cards" AS own
            WHERE own."learner_id" = ${learner} AND own."word_id" = ${Number(to)} AND own."card_type" = card."card_type"
          )
        RETURNING card."id"
      ), moved_hook AS (
        UPDATE "learner_hooks" AS hook SET "word_id" = ${Number(to)}, "updated_at" = now()
        WHERE EXISTS (SELECT 1 FROM removed)
          AND hook."learner_id" = ${learner}
          AND hook."word_id" = ${Number(from)}
          AND NOT EXISTS (
            SELECT 1 FROM "learner_hooks" AS own
            WHERE own."learner_id" = ${learner} AND own."word_id" = ${Number(to)}
          )
      )
      SELECT (SELECT count(*) FROM removed) AS removed
    `)
    const [row] = (result.rows ?? []) as { removed: number | string }[]
    return Number(row?.removed ?? 0) > 0
  }
}

type IdentityDocument = Pick<Word, 'headword' | 'id' | 'lemma' | 'slug' | 'wordType'>

const identityFields = { headword: true, lemma: true, slug: true, wordType: true } as const

function toIdentity(word: IdentityDocument): WordIdentity {
  return { headword: word.headword, id: word.id, lemma: word.lemma, slug: word.slug ?? '', wordType: word.wordType }
}

/**
 * Words for the retired-words notice. A retired word is archived, so it is
 * read by id past the public's access (only its identity, and only for ids
 * from the learner's own vocabulary); successors are read as the public sees
 * them: published and active.
 */
export class PayloadWordLookup implements WordLookupPort {
  constructor(
    private readonly payload = getPayloadClient,
    private readonly find = findPublished,
  ) {}

  async findWords(ids: readonly WordId[]): Promise<WordIdentity[]> {
    if (ids.length === 0) return []
    const payload = await this.payload()
    const { docs } = await payload.find({
      collection: 'words',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      select: identityFields,
      where: { id: { in: [...ids] } },
    })
    return (docs as IdentityDocument[]).map(toIdentity)
  }

  async findActiveByLemma(lemmas: readonly string[]): Promise<WordIdentity[]> {
    if (lemmas.length === 0) return []
    const { docs } = await this.find('words', {
      depth: 0,
      pagination: false,
      select: identityFields,
      where: { and: [{ lemma: { in: [...lemmas] } }, { lifecycleStatus: { equals: 'active' } }] },
    })
    return (docs as IdentityDocument[]).map(toIdentity)
  }
}
