import { sql } from '@payloadcms/db-postgres/drizzle'

import type { SentenceToken } from '@/features/learning/comprehensible'
import type { ActingLearner } from '@/features/learning/repository'
import type { LearnerId } from '@/features/learning/types'
import { getPayloadClient } from '@/lib/payload/getPayload'
import type { JudgedSentence } from './comprehensible-count'
import { utcDay, type Day, type ReviewDay } from './review-days'
import type { ProgressSnapshot, ProgressSnapshotPort, ReviewDaysPort, SentenceIndexPort } from './types'

interface DrizzleExecutor {
  execute(query: unknown): Promise<{ rowCount?: null | number; rows?: unknown[] }>
}

const drizzleOf = (payload: Awaited<ReturnType<typeof getPayloadClient>>) =>
  (payload.db as unknown as { drizzle: DrizzleExecutor }).drizzle

type SentenceRow = { kind: JudgedSentence['kind']; word_ids: (null | number)[] | null }

/**
 * Every published, active example and reading sentence with token links, as
 * the words its tokens link to, in one plain query: the full import has
 * about 132,000 examples and 15,000 reading sentences, which through
 * Payload's find would take many seconds.
 *
 * Only the word of each token is read (`judgeSentence` needs no span), and a
 * word's token is one object shared by every sentence it occurs in, so the
 * whole index stays a few megabytes.
 */
export class PayloadSentenceIndex implements SentenceIndexPort {
  constructor(private readonly payload = getPayloadClient) {}

  async findSentences(): Promise<JudgedSentence[]> {
    const result = await drizzleOf(await this.payload()).execute(sql`
      SELECT 'example' AS "kind", jsonb_path_query_array(e."token_links", '$[*].word') AS "word_ids"
      FROM "examples" e
      WHERE e."_status" = 'published' AND e."lifecycle_status" = 'active'
        AND jsonb_typeof(e."token_links") = 'array' AND jsonb_array_length(e."token_links") > 0
      UNION ALL
      SELECT 'reading' AS "kind", jsonb_path_query_array(r."token_links", '$[*].word') AS "word_ids"
      FROM "reading_pool" r
      WHERE r."_status" = 'published' AND r."lifecycle_status" = 'active'
        AND jsonb_typeof(r."token_links") = 'array' AND jsonb_array_length(r."token_links") > 0
    `)

    const unlinked: SentenceToken = { end: 0, start: 0, word: null }
    const tokens = new Map<number, SentenceToken>()
    const tokenOf = (word: null | number): SentenceToken => {
      if (typeof word !== 'number') return unlinked
      let token = tokens.get(word)
      if (!token) {
        token = { end: 0, start: 0, word }
        tokens.set(word, token)
      }
      return token
    }
    return ((result.rows ?? []) as SentenceRow[]).map((row) => ({
      kind: row.kind,
      tokens: (row.word_ids ?? []).map(tokenOf),
    }))
  }
}

/**
 * The sentence index, read once per time to live and shared by every request
 * of the process, as the grammar index is: it is the same for every learner
 * and changes only with a Wörter import or an editor's save. Concurrent
 * requests share one read; a failed read is not kept.
 */
export class CachedSentenceIndex implements SentenceIndexPort {
  private cached: { at: number; sentences: Promise<JudgedSentence[]> } | null = null

  constructor(
    private readonly inner: SentenceIndexPort,
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  findSentences(): Promise<JudgedSentence[]> {
    const now = this.now()
    if (this.cached && now - this.cached.at < this.ttlMs) return this.cached.sentences

    const sentences = this.inner.findSentences()
    const entry = { at: now, sentences }
    this.cached = entry
    sentences.catch(() => {
      if (this.cached === entry) this.cached = null
    })
    return sentences
  }
}

/** Refuses to act for anyone but the signed-in learner. */
function ownedBy(user: ActingLearner, learnerId: LearnerId): number {
  if (String(learnerId) !== String(user.id)) throw new Error("Refusing to touch another learner's progress")
  return Number(learnerId)
}

const midnight = (day: Day) => `${day}T00:00:00.000Z`

type SnapshotRow = {
  coverage_learnt_spoken: number | string
  coverage_learnt_written: number | string
  coverage_seen_spoken: number | string
  coverage_seen_written: number | string
  day: Date | string
  words_known: number | string
  words_learning: number | string
  words_learnt: number | string
}

function toSnapshot(row: SnapshotRow): ProgressSnapshot {
  return {
    coverage: {
      learnt: { spoken: Number(row.coverage_learnt_spoken), written: Number(row.coverage_learnt_written) },
      seen: { spoken: Number(row.coverage_seen_spoken), written: Number(row.coverage_seen_written) },
    },
    day: utcDay(new Date(row.day)),
    vocabulary: {
      known: Number(row.words_known),
      learning: Number(row.words_learning),
      learnt: Number(row.words_learnt),
    },
  }
}

const snapshotColumns = sql`"day", "coverage_seen_spoken", "coverage_seen_written", "coverage_learnt_spoken",
  "coverage_learnt_written", "words_learning", "words_learnt", "words_known"`

/**
 * A learner's progress snapshots in Payload, for the signed-in learner only.
 * Plain SQL: the day's snapshot is one `INSERT … ON CONFLICT DO UPDATE` on
 * the unique learner + day index, so two requests at once still leave one
 * row with the latest values, and a load that changes nothing writes
 * nothing.
 */
export class PayloadProgressSnapshots implements ProgressSnapshotPort {
  constructor(
    private readonly user: ActingLearner,
    private readonly payload = getPayloadClient,
  ) {}

  async save(learnerId: LearnerId, snapshot: ProgressSnapshot): Promise<void> {
    const learner = ownedBy(this.user, learnerId)
    const { coverage, vocabulary } = snapshot
    await drizzleOf(await this.payload()).execute(sql`
      INSERT INTO "progress_snapshots" ("learner_id", ${snapshotColumns}, "created_at", "updated_at")
      VALUES (${learner}, ${midnight(snapshot.day)}::timestamptz, ${coverage.seen.spoken}, ${coverage.seen.written},
        ${coverage.learnt.spoken}, ${coverage.learnt.written}, ${vocabulary.learning}, ${vocabulary.learnt},
        ${vocabulary.known}, now(), now())
      ON CONFLICT ("learner_id", "day") DO UPDATE SET
        "coverage_seen_spoken" = EXCLUDED."coverage_seen_spoken",
        "coverage_seen_written" = EXCLUDED."coverage_seen_written",
        "coverage_learnt_spoken" = EXCLUDED."coverage_learnt_spoken",
        "coverage_learnt_written" = EXCLUDED."coverage_learnt_written",
        "words_learning" = EXCLUDED."words_learning",
        "words_learnt" = EXCLUDED."words_learnt",
        "words_known" = EXCLUDED."words_known",
        "updated_at" = now()
      WHERE ("progress_snapshots"."coverage_seen_spoken", "progress_snapshots"."coverage_seen_written",
          "progress_snapshots"."coverage_learnt_spoken", "progress_snapshots"."coverage_learnt_written",
          "progress_snapshots"."words_learning", "progress_snapshots"."words_learnt", "progress_snapshots"."words_known")
        IS DISTINCT FROM (EXCLUDED."coverage_seen_spoken", EXCLUDED."coverage_seen_written",
          EXCLUDED."coverage_learnt_spoken", EXCLUDED."coverage_learnt_written",
          EXCLUDED."words_learning", EXCLUDED."words_learnt", EXCLUDED."words_known")
    `)
  }

  async findSince(learnerId: LearnerId, since: Day): Promise<ProgressSnapshot[]> {
    const learner = ownedBy(this.user, learnerId)
    const result = await drizzleOf(await this.payload()).execute(sql`
      SELECT ${snapshotColumns} FROM "progress_snapshots"
      WHERE "learner_id" = ${learner} AND "day" >= ${midnight(since)}::timestamptz
      ORDER BY "day"
    `)
    return ((result.rows ?? []) as SnapshotRow[]).map(toSnapshot)
  }

  async findLatestBefore(learnerId: LearnerId, day: Day): Promise<null | ProgressSnapshot> {
    const learner = ownedBy(this.user, learnerId)
    const result = await drizzleOf(await this.payload()).execute(sql`
      SELECT ${snapshotColumns} FROM "progress_snapshots"
      WHERE "learner_id" = ${learner} AND "day" < ${midnight(day)}::timestamptz
      ORDER BY "day" DESC
      LIMIT 1
    `)
    const [row] = (result.rows ?? []) as SnapshotRow[]
    return row ? toSnapshot(row) : null
  }
}

/**
 * A learner's review log (#37) counted per UTC day, for the signed-in learner
 * only: one grouped query over the learner's indexed log.
 */
export class PayloadReviewDays implements ReviewDaysPort {
  constructor(
    private readonly user: ActingLearner,
    private readonly payload = getPayloadClient,
  ) {}

  async findReviewDays(learnerId: LearnerId): Promise<ReviewDay[]> {
    const learner = ownedBy(this.user, learnerId)
    const result = await drizzleOf(await this.payload()).execute(sql`
      SELECT to_char("reviewed_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS "day", count(*) AS "reviews"
      FROM "review_logs"
      WHERE "learner_id" = ${learner}
      GROUP BY 1
      ORDER BY 1
    `)
    return ((result.rows ?? []) as { day: string; reviews: number | string }[]).map((row) => ({
      day: row.day,
      reviews: Number(row.reviews),
    }))
  }
}
