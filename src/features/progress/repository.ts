import { sql } from '@payloadcms/db-postgres/drizzle'

import type { SentenceToken } from '@/features/learning/comprehensible'
import { getPayloadClient } from '@/lib/payload/getPayload'
import type { JudgedSentence } from './comprehensible-count'
import type { SentenceIndexPort } from './types'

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
