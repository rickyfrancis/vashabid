import { describe, expect, test } from 'vitest'

import { defaultLearningSetup, type LearningOptions } from '@/features/learning-options/options'
import { LearningEngine } from '@/features/learning/engine'
import { GrammarPathEngine } from '@/features/learning/grammar-path'
import { InMemoryGrammarIndex, InMemoryGrammarProgress } from '@/features/learning/grammar-path-in-memory'
import {
  InMemoryContentIndex,
  InMemoryReviewStates,
  InMemoryVocabularyRepository,
} from '@/features/learning/in-memory'
import type {
  IndexWord,
  LearnerContext,
  LearnerId,
  VocabularyEntry,
  VocabularyRepositoryPort,
  WordReviewState,
} from '@/features/learning/types'
import { InMemoryShadowedSentences } from '@/features/shadowing/in-memory'
import type { JudgedSentence } from './comprehensible-count'
import { InMemoryProgressSnapshots, InMemoryReviewDays, InMemorySentenceIndex } from './in-memory'
import type { ReviewDay } from './review-days'
import { ProgressService } from './service'
import { SnapshotKeeper } from './snapshot-keeper'

const NOW = new Date('2026-12-11T10:00:00.000Z')
const LEARNER_ID = 7

type Learner = Extract<LearnerContext, { kind: 'learner' }>

function learner(options: Partial<LearningOptions> = {}): Learner {
  return {
    dailyNewWordLimit: 20,
    id: LEARNER_ID,
    kind: 'learner',
    options: { ...defaultLearningSetup.options, coverageTracking: true, ...options },
  }
}

/**
 * Words 1–20, 10 per batch. Words 1–4 carry coverage shares (% of spoken and
 * of written tokens); words 1–5 are A1, 11–12 A2.
 */
const WORDS: IndexWord[] = Array.from({ length: 20 }, (_, index) => {
  const id = index + 1
  const shares: Record<number, [number, number]> = { 1: [4, 3], 2: [2.5, 1.5], 3: [1, 2], 4: [0.5, 0.25] }
  return {
    batch: id <= 10 ? 1 : 2,
    cefrLevel: id <= 5 ? 'A1' : id === 11 || id === 12 ? 'A2' : null,
    coverageShareSpoken: shares[id]?.[0] ?? null,
    coverageShareWritten: shares[id]?.[1] ?? null,
    id,
    rank: id,
  }
})

function entry(wordId: number, overrides: Partial<VocabularyEntry> = {}): VocabularyEntry {
  return { addedAt: NOW, addedHow: 'batch-path', known: false, retired: false, wordId, ...overrides }
}

const review = (wordId: number, stabilityDays: number): WordReviewState => ({
  introducedAt: new Date('2026-12-01T09:00:00.000Z'),
  stabilityDays,
  wordId,
})

const sentence = (kind: JudgedSentence['kind'], words: number[]): JudgedSentence => ({
  kind,
  tokens: words.map((word, index) => ({ end: index + 1, start: index, word })),
})

/** The vocabulary, whose next read can be held until released: one request stalling while another runs. */
class HeldVocabulary implements VocabularyRepositoryPort {
  private held: null | { release: Promise<void>; reached: () => void } = null

  constructor(private readonly inner: InMemoryVocabularyRepository) {}

  holdNextRead(): { reached: Promise<void>; release: () => void } {
    let reached!: () => void
    let release!: () => void
    const reachedPromise = new Promise<void>((resolve) => (reached = resolve))
    this.held = { reached, release: new Promise<void>((resolve) => (release = resolve)) }
    return { reached: reachedPromise, release }
  }

  async findByLearner(learnerId: LearnerId): Promise<VocabularyEntry[]> {
    const held = this.held
    this.held = null
    if (held) {
      held.reached()
      await held.release
    }
    return this.inner.findByLearner(learnerId)
  }

  findEntry: VocabularyRepositoryPort['findEntry'] = (...args) => this.inner.findEntry(...args)
  add: VocabularyRepositoryPort['add'] = (...args) => this.inner.add(...args)
  addMany: VocabularyRepositoryPort['addMany'] = (...args) => this.inner.addMany(...args)
  markKnown: VocabularyRepositoryPort['markKnown'] = (...args) => this.inner.markKnown(...args)
}

/**
 * A learner who knows words 1 and 2, has learnt word 3 in review, is
 * learning words 4 and 12, and had word 5 retired.
 */
async function setup({
  entries = [entry(1, { known: true }), entry(2, { known: true }), entry(3), entry(4), entry(12), entry(5, { retired: true })],
  reviewDays = [] as ReviewDay[],
  reviews = [review(3, 40), review(4, 5), review(12, 1)],
  shadowed = [] as { day: string; sentence: string }[],
} = {}) {
  const vocabulary = new InMemoryVocabularyRepository()
  for (const item of entries) await vocabulary.add(LEARNER_ID, item)
  const grammarProgress = new InMemoryGrammarProgress()
  const snapshots = new InMemoryProgressSnapshots()
  const shadowedSentences = new InMemoryShadowedSentences()
  for (const item of shadowed) await shadowedSentences.save(LEARNER_ID, item, null)
  await shadowedSentences.save(8, { day: '2026-12-11', sentence: "Another learner's." }, null)
  const heldVocabulary = new HeldVocabulary(vocabulary)
  const engine = new LearningEngine({
    content: new InMemoryContentIndex(WORDS),
    reviews: new InMemoryReviewStates({ [LEARNER_ID]: reviews }),
    vocabulary: heldVocabulary,
  })
  const service = new ProgressService({
    engine,
    grammar: new GrammarPathEngine({
      grammar: new InMemoryGrammarIndex([
        {
          exercises: [],
          firstBatch: 1,
          id: 1,
          prerequisites: [],
          sentences: Array.from({ length: 10 }, (_, index) => ({ id: index + 1, wordIds: [1, 2] })),
        },
        { exercises: [], firstBatch: 2, id: 2, prerequisites: [1], sentences: [] },
      ]),
      progress: grammarProgress,
    }),
    reviewDays: new InMemoryReviewDays({ [LEARNER_ID]: reviewDays }),
    sentences: new InMemorySentenceIndex([
      sentence('example', [1, 2, 3]),
      sentence('example', [1, 9]),
      sentence('example', [8, 9]),
      sentence('reading', [2, 4, 12]),
      sentence('reading', [15, 16]),
    ]),
    shadowedDays: shadowedSentences,
    snapshots,
  })
  return { engine, grammarProgress, heldVocabulary, keeper: new SnapshotKeeper({ engine, snapshots }), service, snapshots, vocabulary }
}

describe('the progress view', () => {
  test('shows the sentences shadowed on each of the last 30 days (#87), which are no reviews and no streak', async () => {
    const { service } = await setup({
      shadowed: [
        { day: '2026-12-11', sentence: 'Ich bin müde.' },
        { day: '2026-12-11', sentence: 'Es regnet.' },
        { day: '2026-12-10', sentence: 'Ich bin müde.' },
        { day: '2026-11-12', sentence: 'Na los!' },
        { day: '2026-11-11', sentence: 'Zu lange her.' },
      ],
    })

    const { reviews, shadowing } = await service.getProgress(learner(), NOW)

    expect(shadowing.days).toHaveLength(30)
    expect(shadowing.days.filter((day) => day.sentences > 0)).toEqual([
      { day: '2026-11-12', sentences: 1 },
      { day: '2026-12-10', sentences: 1 },
      { day: '2026-12-11', sentences: 2 },
    ])
    expect(shadowing.total).toBe(4)
    expect(reviews).toMatchObject({ streak: 0, total: 0 })
  })

  test('shows each figure for a learner with some reviews', async () => {
    const { grammarProgress, service } = await setup({
      reviewDays: [
        { day: '2026-12-01', reviews: 6 },
        { day: '2026-12-09', reviews: 4 },
        { day: '2026-12-10', reviews: 10 },
        { day: '2026-12-11', reviews: 2 },
      ],
    })
    await grammarProgress.setDoneMark(LEARNER_ID, 2, true)

    const view = await service.getProgress(learner(), NOW)

    expect(view.today).toBe('2026-12-11')
    expect(view.vocabulary).toEqual({ known: 2, learning: 2, learnt: 1, retired: 1, total: 5 })
    expect(view.coverage).toEqual({
      learnt: { spoken: 7.5, written: 6.5 },
      seen: { spoken: 8, written: 6.75 },
    })
    expect(view.batches).toEqual([
      { batch: 1, inVocabulary: 4, learnt: 3, total: 10 },
      { batch: 2, inVocabulary: 1, learnt: 0, total: 10 },
    ])
    expect(view.cefrLevels).toEqual([
      { inVocabulary: 4, level: 'A1', total: 5 },
      { inVocabulary: 1, level: 'A2', total: 2 },
    ])
    expect(view.grammar).toEqual({ done: 1, ready: 1, topics: 2 })
    expect(view.comprehensible).toEqual({ examples: 2, reading: 1 })
    expect(view.reviews.days).toHaveLength(30)
    expect(view.reviews.days.slice(-3)).toEqual([
      { day: '2026-12-09', reviews: 4 },
      { day: '2026-12-10', reviews: 10 },
      { day: '2026-12-11', reviews: 2 },
    ])
    expect(view.reviews.total).toBe(22)
    expect(view.reviews.streak).toBe(3)
  })

  test("coverage equals the sum of the vocabulary words' coverage shares", async () => {
    const { service } = await setup({
      entries: [entry(1, { known: true }), entry(2), entry(4)],
      reviews: [review(2, 30), review(4, 2)],
    })

    const view = await service.getProgress(learner(), NOW)

    // Seen: words 1, 2 and 4; learnt: word 1 (known) and word 2 (solid).
    expect(view.coverage).toEqual({
      learnt: { spoken: 4 + 2.5, written: 3 + 1.5 },
      seen: { spoken: 4 + 2.5 + 0.5, written: 3 + 1.5 + 0.25 },
    })
  })

  test('lists the batches with words in the vocabulary, and the current batch', async () => {
    const { service } = await setup({ entries: [entry(12)], reviews: [] })

    const view = await service.getProgress(learner(), NOW)

    expect(view.batches.map((batch) => batch.batch)).toEqual([1, 2])
    expect(view.batches[0]).toEqual({ batch: 1, inVocabulary: 0, learnt: 0, total: 10 })
  })

  test('shows no coverage while coverage tracking is off, and still keeps the day’s snapshot', async () => {
    const { service, snapshots } = await setup()

    const view = await service.getProgress(learner({ coverageTracking: false }), NOW)

    expect(view.coverage).toBeNull()
    expect(view.coverageHistory).toBeNull()
    expect(snapshots.all(LEARNER_ID).map((snapshot) => snapshot.day)).toEqual(['2026-12-11'])
  })

  test('a learner without reviews has no streak and 30 days of none', async () => {
    const { service } = await setup({ entries: [], reviews: [] })

    const view = await service.getProgress(learner(), NOW)

    expect(view.reviews.streak).toBe(0)
    expect(view.reviews.total).toBe(0)
    expect(view.vocabulary).toEqual({ known: 0, learning: 0, learnt: 0, retired: 0, total: 0 })
  })
})

describe('daily snapshots', () => {
  test("opening the progress view keeps today's snapshot: coverage and the vocabulary by stage", async () => {
    const { service, snapshots } = await setup()

    await service.getProgress(learner(), NOW)

    expect(snapshots.all(LEARNER_ID)).toEqual([
      {
        coverage: { learnt: { spoken: 7.5, written: 6.5 }, seen: { spoken: 8, written: 6.75 } },
        day: '2026-12-11',
        vocabulary: { known: 2, learning: 2, learnt: 1 },
      },
    ])
  })

  test("a later load the same day replaces the day's snapshot with the latest values", async () => {
    const { service, snapshots, vocabulary } = await setup()
    await service.getProgress(learner(), NOW)

    await vocabulary.add(LEARNER_ID, entry(6, { known: true }))
    await service.getProgress(learner(), new Date('2026-12-11T22:00:00.000Z'))

    expect(snapshots.all(LEARNER_ID)).toHaveLength(1)
    expect(snapshots.all(LEARNER_ID)[0].vocabulary).toEqual({ known: 3, learning: 2, learnt: 1 })
  })

  test('requests overlapping: one that started first but read the vocabulary last keeps its newer state', async () => {
    const { heldVocabulary, service, snapshots, vocabulary } = await setup()
    const later = new Date(NOW.getTime() + 5_000)

    // A starts first and stalls before reading the vocabulary.
    const hold = heldVocabulary.holdNextRead()
    const a = service.getProgress(learner(), NOW)
    await hold.reached
    // B starts later, reads the old vocabulary and saves it.
    await service.getProgress(learner(), later)
    expect(snapshots.all(LEARNER_ID)[0].vocabulary.known).toBe(2)
    // A word is added; then A reads the vocabulary and saves.
    await vocabulary.add(LEARNER_ID, entry(6, { known: true }))
    hold.release()
    const view = await a

    expect(view.vocabulary.known).toBe(3)
    expect(snapshots.all(LEARNER_ID)).toHaveLength(1)
    expect(snapshots.all(LEARNER_ID)[0].vocabulary).toEqual({ known: 3, learning: 2, learnt: 1 })
  })

  test("a page's deferred snapshot of an older state, saved after a newer one, leaves the newer state", async () => {
    const { engine, keeper, service, snapshots, vocabulary } = await setup()
    // Request A begins its snapshot and reads the state for its page.
    const pending = await keeper.begin(learner(), NOW)
    const older = await engine.load(learner())
    // A word is added, and request B keeps the newer state.
    await vocabulary.add(LEARNER_ID, entry(6, { known: true }))
    await service.getProgress(learner(), new Date(NOW.getTime() + 5_000))

    // A's write, deferred until after its response, lands last.
    await keeper.keep(pending, older)

    expect(snapshots.all(LEARNER_ID)).toHaveLength(1)
    expect(snapshots.all(LEARNER_ID)[0].vocabulary).toEqual({ known: 3, learning: 2, learnt: 1 })
  })

  test('build the coverage history: each of the last 90 days, the last value carried over days without one', async () => {
    const { service, snapshots } = await setup()
    const coverage = (spoken: number) => ({ learnt: { spoken: 0, written: 0 }, seen: { spoken, written: 0 } })
    const vocabulary = { known: 0, learning: 1, learnt: 0 }
    // Before the 90 days: carried into the first of them.
    await snapshots.saveIfUnchanged(LEARNER_ID, { coverage: coverage(1), day: '2026-08-01', vocabulary }, null)
    await snapshots.saveIfUnchanged(LEARNER_ID, { coverage: coverage(3), day: '2026-12-01', vocabulary }, null)
    await snapshots.saveIfUnchanged(LEARNER_ID, { coverage: coverage(5), day: '2026-12-08', vocabulary }, null)

    const view = await service.getProgress(learner(), NOW)
    const history = view.coverageHistory!

    expect(history.days).toHaveLength(90)
    expect(history.days[0].day).toBe('2026-09-13')
    expect(history.days[0].coverage?.seen.spoken).toBe(1)
    const on = (day: string) => history.days.find((point) => point.day === day)?.coverage?.seen.spoken
    expect(on('2026-11-30')).toBe(1)
    expect(on('2026-12-01')).toBe(3)
    expect(on('2026-12-07')).toBe(3)
    expect(on('2026-12-08')).toBe(5)
    expect(on('2026-12-10')).toBe(5)
    // Today: the snapshot this load kept.
    expect(on('2026-12-11')).toBe(8)
    // The table lists the days a snapshot was kept, newest first.
    expect(history.snapshots.map((snapshot) => snapshot.day)).toEqual(['2026-12-11', '2026-12-08', '2026-12-01'])
  })

  test('a history starting inside the 90 days has no value before its first snapshot', async () => {
    const { service } = await setup()

    const history = (await service.getProgress(learner(), NOW)).coverageHistory!

    expect(history.days[0].coverage).toBeNull()
    expect(history.days.at(-1)?.coverage?.seen.spoken).toBe(8)
  })
})
