import { describe, expect, test, vi } from 'vitest'

import { CachedSentenceIndex, PayloadProgressSnapshots, PayloadReviewDays, PayloadSentenceIndex } from './repository'

const payloadWith = (execute: ReturnType<typeof vi.fn>) => async () => ({ db: { drizzle: { execute } } }) as never

describe('the sentence index', () => {
  test("reads every published, active example and reading sentence as its tokens' words, in one query", async () => {
    const execute = vi.fn(async () => ({
      rows: [
        { kind: 'example', word_ids: [1, null, 2] },
        { kind: 'reading', word_ids: [2] },
      ],
    }))

    const sentences = await new PayloadSentenceIndex(payloadWith(execute)).findSentences()

    expect(sentences.map((sentence) => ({ kind: sentence.kind, words: sentence.tokens.map((token) => token.word) }))).toEqual([
      { kind: 'example', words: [1, null, 2] },
      { kind: 'reading', words: [2] },
    ])
    expect(execute).toHaveBeenCalledTimes(1)
    const query = JSON.stringify(execute.mock.calls[0])
    expect(query).toMatch(/FROM \\"examples\\"/)
    expect(query).toMatch(/FROM \\"reading_pool\\"/)
    expect(query).toMatch(/_status/)
    expect(query).toMatch(/lifecycle_status/)
  })
})

describe('progress snapshots in Payload', () => {
  const snapshot = {
    capturedAt: new Date('2026-12-11T10:00:05.000Z'),
    coverage: { learnt: { spoken: 7.5, written: 6.5 }, seen: { spoken: 8, written: 6.75 } },
    day: '2026-12-11',
    vocabulary: { known: 2, learning: 2, learnt: 1 },
  }

  test("keeps the day's snapshot in one upsert on learner and day: made the first time, replaced after", async () => {
    const execute = vi.fn(async () => ({ rowCount: 1, rows: [] }))

    await new PayloadProgressSnapshots({ id: 7 }, payloadWith(execute)).save(7, snapshot)

    expect(execute).toHaveBeenCalledTimes(1)
    const query = JSON.stringify(execute.mock.calls[0])
    expect(query).toMatch(/INSERT INTO \\"progress_snapshots\\"/)
    expect(query).toMatch(/ON CONFLICT \(\\"learner_id\\", \\"day\\"\) DO UPDATE/)
    expect(query).toContain('2026-12-11T00:00:00.000Z')
    for (const value of [7, 7.5, 6.5, 8, 6.75, 2, 1]) expect(query).toContain(`${value}`)
  })

  test('never replaces a snapshot with one captured earlier, however late it is saved', async () => {
    const execute = vi.fn(async () => ({ rowCount: 0, rows: [] }))

    await new PayloadProgressSnapshots({ id: 7 }, payloadWith(execute)).save(7, snapshot)

    const query = JSON.stringify(execute.mock.calls[0])
    expect(query).toContain('2026-12-11T10:00:05.000Z')
    expect(query).toMatch(/\\"captured_at\\" = EXCLUDED\.\\"captured_at\\"/)
    expect(query).toMatch(/WHERE EXCLUDED\.\\"captured_at\\" >= \\"progress_snapshots\\"\.\\"captured_at\\"/)
  })

  test("reads the learner's snapshots from a day on, and the latest before a day", async () => {
    const row = {
      captured_at: new Date('2026-12-11T10:00:05.000Z'),
      coverage_learnt_spoken: '7.5',
      coverage_learnt_written: '6.5',
      coverage_seen_spoken: '8',
      coverage_seen_written: '6.75',
      day: new Date('2026-12-11T00:00:00.000Z'),
      words_known: '2',
      words_learning: '2',
      words_learnt: '1',
    }
    const execute = vi.fn(async () => ({ rows: [row] }))
    const snapshots = new PayloadProgressSnapshots({ id: 7 }, payloadWith(execute))

    expect(await snapshots.findSince(7, '2026-09-13')).toEqual([snapshot])
    expect(JSON.stringify(execute.mock.calls[0])).toContain('2026-09-13T00:00:00.000Z')
    expect(await snapshots.findLatestBefore(7, '2026-09-13')).toEqual(snapshot)

    execute.mockResolvedValueOnce({ rows: [] })
    expect(await snapshots.findLatestBefore(7, '2026-09-13')).toBeNull()
  })

  test("refuses another learner's snapshots", async () => {
    const snapshots = new PayloadProgressSnapshots({ id: 7 }, payloadWith(vi.fn()))

    await expect(snapshots.save(8, snapshot)).rejects.toThrow(/another learner/)
    await expect(snapshots.findSince(8, '2026-09-13')).rejects.toThrow(/another learner/)
    await expect(snapshots.findLatestBefore(8, '2026-09-13')).rejects.toThrow(/another learner/)
  })
})

describe('review days in Payload', () => {
  test("counts the learner's review log per UTC day", async () => {
    const execute = vi.fn(async () => ({
      rows: [
        { day: '2026-12-10', reviews: '12' },
        { day: '2026-12-11', reviews: 3 },
      ],
    }))

    const days = await new PayloadReviewDays({ id: 7 }, payloadWith(execute)).findReviewDays(7)

    expect(days).toEqual([
      { day: '2026-12-10', reviews: 12 },
      { day: '2026-12-11', reviews: 3 },
    ])
    const query = JSON.stringify(execute.mock.calls[0])
    expect(query).toMatch(/FROM \\"review_logs\\"/)
    expect(query).toMatch(/AT TIME ZONE 'UTC'/)
  })

  test("refuses another learner's review log", async () => {
    await expect(new PayloadReviewDays({ id: 7 }, payloadWith(vi.fn())).findReviewDays(8)).rejects.toThrow(
      /another learner/,
    )
  })
})

describe('the cached sentence index', () => {
  test('reads the sentences once for every request within its time to live, then again', async () => {
    let now = 0
    const sentences = [{ kind: 'example' as const, tokens: [] }]
    const inner = { findSentences: vi.fn(async () => sentences) }
    const index = new CachedSentenceIndex(inner, 60_000, () => now)

    await Promise.all([index.findSentences(), index.findSentences()])
    now = 59_999
    expect(await index.findSentences()).toBe(sentences)
    expect(inner.findSentences).toHaveBeenCalledTimes(1)

    now = 60_000
    await index.findSentences()
    expect(inner.findSentences).toHaveBeenCalledTimes(2)
  })

  test('does not keep a failed read', async () => {
    const inner = {
      findSentences: vi.fn().mockRejectedValueOnce(new Error('database gone')).mockResolvedValueOnce([]),
    }
    const index = new CachedSentenceIndex(inner, 60_000, () => 0)

    await expect(index.findSentences()).rejects.toThrow('database gone')
    expect(await index.findSentences()).toEqual([])
  })
})
