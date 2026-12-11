import type { Vocabulary, Word } from '@payload-types'
import { sql } from '@payloadcms/db-postgres/drizzle'

import { hiddenUsageLabels } from '@/features/learning-options/hidden-words'
import type { CefrLevel } from '@/lib/content/cefr'
import { findPublished } from '@/lib/payload'
import { getPayloadClient } from '@/lib/payload/getPayload'
import type {
  AddedHow,
  ContentIndexPort,
  IndexWord,
  LearnerId,
  NewVocabularyEntry,
  VocabularyEntry,
  VocabularyRepositoryPort,
  WordId,
} from './types'

/** Whatever `payload.auth()` returned for the signed-in learner. */
export interface ActingLearner {
  id: number | string
}

type StoredEntry = Pick<Vocabulary, 'addedAt' | 'addedHow' | 'known' | 'retired' | 'word'> & {
  id: number
}

function toEntry(document: StoredEntry): VocabularyEntry {
  return {
    addedAt: new Date(document.addedAt),
    addedHow: document.addedHow as AddedHow,
    known: document.known === true,
    retired: document.retired === true,
    wordId: typeof document.word === 'object' ? document.word.id : document.word,
  }
}

const entryFields = { addedAt: true, addedHow: true, known: true, retired: true, word: true } as const

interface DrizzleExecutor {
  execute(query: unknown): Promise<{ rowCount?: number | null; rows?: unknown[] }>
}

/**
 * The vocabulary in Payload, for one signed-in learner. Reads and single
 * writes go through the Local API under the learner's own access (the owner
 * is stamped by `forceVocabularyOwner`); the bulk write of a starting batch
 * is one SQL statement, for the same learner only.
 */
export class PayloadVocabularyRepository implements VocabularyRepositoryPort {
  constructor(
    private readonly user: ActingLearner,
    private readonly payload = getPayloadClient,
  ) {}

  private own(learnerId: LearnerId): void {
    if (String(learnerId) !== String(this.user.id)) {
      throw new Error("Refusing to touch another learner's vocabulary")
    }
  }

  async findByLearner(learnerId: LearnerId): Promise<VocabularyEntry[]> {
    this.own(learnerId)
    const payload = await this.payload()
    const { docs } = await payload.find({
      collection: 'vocabulary',
      depth: 0,
      overrideAccess: false,
      pagination: false,
      select: entryFields,
      user: this.user as never,
      where: { learner: { equals: learnerId } },
    })
    return (docs as StoredEntry[]).map(toEntry)
  }

  private async findDocument(learnerId: LearnerId, wordId: WordId): Promise<StoredEntry | null> {
    this.own(learnerId)
    const payload = await this.payload()
    const { docs } = await payload.find({
      collection: 'vocabulary',
      depth: 0,
      limit: 1,
      overrideAccess: false,
      select: entryFields,
      user: this.user as never,
      where: { and: [{ learner: { equals: learnerId } }, { word: { equals: wordId } }] },
    })
    return (docs[0] as StoredEntry | undefined) ?? null
  }

  async findEntry(learnerId: LearnerId, wordId: WordId): Promise<VocabularyEntry | null> {
    const document = await this.findDocument(learnerId, wordId)
    return document ? toEntry(document) : null
  }

  async add(learnerId: LearnerId, entry: NewVocabularyEntry): Promise<void> {
    this.own(learnerId)
    const payload = await this.payload()
    await payload.create({
      collection: 'vocabulary',
      // `learner` is left out on purpose: the collection stamps the requester.
      data: {
        addedAt: entry.addedAt.toISOString(),
        addedHow: entry.addedHow,
        known: entry.known,
        word: entry.wordId,
      } as never,
      overrideAccess: false,
      user: this.user as never,
    })
  }

  /**
   * One `INSERT … SELECT … ON CONFLICT DO NOTHING`: a starting batch
   * of 151 adds about 15,000 entries, which one by one through the Local API
   * would take minutes. The unique index on learner and word skips the words
   * already in the vocabulary, so nothing is ever overwritten.
   */
  async addMany(learnerId: LearnerId, entries: NewVocabularyEntry[]): Promise<number> {
    this.own(learnerId)
    if (entries.length === 0) return 0

    const payload = await this.payload()
    const db = (payload.db as unknown as { drizzle: DrizzleExecutor }).drizzle
    // One JSON parameter: drizzle would expand a JS array into one parameter per element.
    const rows = JSON.stringify(
      entries.map((entry) => ({
        added_at: entry.addedAt.toISOString(),
        added_how: entry.addedHow,
        known: entry.known,
        word_id: Number(entry.wordId),
      })),
    )

    const result = await db.execute(sql`
      INSERT INTO "vocabulary" ("learner_id", "word_id", "added_how", "known", "retired", "added_at")
      SELECT ${Number(learnerId)}, entry.word_id, entry.added_how::"enum_vocabulary_added_how", entry.known, false, entry.added_at
      FROM jsonb_to_recordset(${rows}::jsonb)
        AS entry(word_id integer, added_how text, known boolean, added_at timestamptz)
      ON CONFLICT ("learner_id", "word_id") DO NOTHING
    `)
    return result.rowCount ?? 0
  }

  async markKnown(learnerId: LearnerId, wordId: WordId): Promise<void> {
    const document = await this.findDocument(learnerId, wordId)
    if (!document) return

    const payload = await this.payload()
    await payload.update({
      collection: 'vocabulary',
      data: { known: true },
      id: document.id,
      overrideAccess: false,
      user: this.user as never,
    })
  }
}

type LabelledDocument = Pick<Word, 'id' | 'meanings' | 'usageLabels'>

/**
 * The content index: every active, published word with its place in Wörter's
 * order, and the usage labels the hide rule reads. Words without a rank or
 * batch (made by hand in the CMS) come last, outside every batch, so a learner
 * who adds one from its page still gets it among today's new words.
 *
 * Rank, batch, CEFR level and coverage shares of all ~15,000 words come from one plain query (through
 * Payload's find they take about 3 s, by SQL milliseconds); the labels only
 * for the few words that carry one the hide rule hides, through Payload's
 * find with the public's access. Every other word is labelled with nothing,
 * which `isHiddenWord` reads as shown.
 */
export class PayloadContentIndex implements ContentIndexPort {
  constructor(
    private readonly payload = getPayloadClient,
    private readonly find = findPublished,
  ) {}

  async findWords(): Promise<IndexWord[]> {
    const payload = await this.payload()
    const db = (payload.db as unknown as { drizzle: DrizzleExecutor }).drizzle
    const [ordered, labelled] = await Promise.all([
      db.execute(sql`
        SELECT "id", "rank", "batch", "cefr_level",
          "measures_coverage_share_spoken" AS "coverage_share_spoken",
          "measures_coverage_share_written" AS "coverage_share_written"
        FROM "words"
        WHERE "_status" = 'published' AND "lifecycle_status" = 'active'
        ORDER BY "rank" NULLS LAST, "id"
      `),
      this.find('words', {
        depth: 0,
        pagination: false,
        select: { meanings: { usageLabels: true }, usageLabels: true },
        where: {
          and: [
            { lifecycleStatus: { equals: 'active' } },
            {
              or: [
                { usageLabels: { in: [...hiddenUsageLabels] } },
                { 'meanings.usageLabels': { in: [...hiddenUsageLabels] } },
              ],
            },
          ],
        },
      }),
    ])

    const labels = new Map(
      (labelled.docs as LabelledDocument[]).map((word) => [String(word.id), word]),
    )
    return ((ordered.rows ?? []) as IndexRow[]).map((row) => toIndexWord(row, labels.get(String(row.id))))
  }

  /**
   * One word, as `findWords` gives it: one row by SQL, and its labels through
   * Payload's find with the public's access. Null when it is not active and
   * published. An answer asks it, so it must not load the whole index.
   */
  async findWord(wordId: WordId): Promise<IndexWord | null> {
    const payload = await this.payload()
    const db = (payload.db as unknown as { drizzle: DrizzleExecutor }).drizzle
    const result = await db.execute(sql`
      SELECT "id", "rank", "batch", "cefr_level",
        "measures_coverage_share_spoken" AS "coverage_share_spoken",
        "measures_coverage_share_written" AS "coverage_share_written"
      FROM "words"
      WHERE "id" = ${Number(wordId)} AND "_status" = 'published' AND "lifecycle_status" = 'active'
    `)
    const [row] = (result.rows ?? []) as IndexRow[]
    if (!row) return null

    const { docs } = await this.find('words', {
      depth: 0,
      limit: 1,
      select: { meanings: { usageLabels: true }, usageLabels: true },
      where: { id: { equals: Number(wordId) } },
    })
    return toIndexWord(row, docs[0] as LabelledDocument | undefined)
  }
}

type IndexRow = {
  batch: number | null
  cefr_level?: CefrLevel | null
  coverage_share_spoken?: number | string | null
  coverage_share_written?: number | string | null
  id: number
  rank: number | null
}

const numberOrNull = (value: number | string | null | undefined) =>
  value === null || value === undefined ? null : Number(value)

function toIndexWord(row: IndexRow, word: LabelledDocument | undefined): IndexWord {
  return {
    batch: numberOrNull(row.batch),
    cefrLevel: row.cefr_level ?? null,
    coverageShareSpoken: numberOrNull(row.coverage_share_spoken),
    coverageShareWritten: numberOrNull(row.coverage_share_written),
    id: Number(row.id),
    meanings: (word?.meanings ?? []).map((meaning) => ({
      usageLabels: meaning.usageLabels ?? [],
    })),
    rank: numberOrNull(row.rank),
    usageLabels: word?.usageLabels ?? [],
  }
}
