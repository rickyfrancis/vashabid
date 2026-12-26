// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import type { Session } from '@/features/auth/types'
import { defaultLearningSetup } from '@/features/learning-options/options'
import { FakeScheduler } from '@/features/learning/fake-scheduler'
import type { LearnerContext } from '@/features/learning/types'
import { readExamWordList } from '@/lib/exam-word-list/list-file'
import { loadExamWordList } from '@/lib/exam-word-list/load'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'

/**
 * The exam words of #145 on a real Postgres: the list words as the Words page and the exam path read them, the
 * setting in the exam profile, and the order in which new words come. Runs where a database server is configured
 * (locally `.env.local`); the database is its own and is dropped after.
 */
const url = process.env.DATABASE_URL

const NOW = new Date('2026-12-01T09:00:00.000Z')

describe.skipIf(!url)('the exam words (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let directory: string
  let learner: { accountStatus: 'active'; collection: 'users'; id: number; role: 'learner' }
  const id: Record<string, number> = {}

  async function word(lemma: string, rank: number, data: Record<string, unknown> = {}) {
    const doc = (await payload.create({
      collection: 'words',
      data: {
        _status: 'published',
        batch: Math.ceil(rank / 100),
        cefrLevel: 'A1',
        english: { meanings: [{ meaning: `${lemma} in English` }] },
        headword: lemma,
        importKey: `${lemma}|verb`,
        lemma,
        rank,
        slug: lemma.toLowerCase(),
        wordType: 'verb',
        ...data,
      } as never,
      overrideAccess: true,
    })) as unknown as { id: number }
    id[lemma] = doc.id
  }

  async function importList(...lines: string[]) {
    const file = path.join(directory, 'list.csv')
    writeFileSync(file, ['lemma,wordType,topics,word', ...lines].join('\n'))
    await loadExamWordList(payload, readExamWordList(file))
  }

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('exam_words145'))
    directory = mkdtempSync(path.join(tmpdir(), 'exam-words-'))
    for (const [lemma, rank] of [['sein', 2], ['gehen', 34], ['kommen', 42], ['wohnen', 150], ['mieten', 900], ['zahlen', 400], ['fehlen', 500]] as const) {
      await word(lemma, rank)
    }
    await payload.update({
      collection: 'words',
      data: { bangla: { meanings: [{ meaning: 'বাংলা অর্থ' }] }, review: { banglaReviewed: true } } as never,
      id: id.wohnen,
      overrideAccess: true,
    })
    const user = (await payload.create({
      collection: 'users',
      data: { accountStatus: 'active', displayName: 'Exam Learner', email: 'exam-words145@example.com', password: 'a-long-enough-password', role: 'learner', uiLocale: 'en' } as never,
      overrideAccess: true,
    })) as unknown as { id: number }
    learner = { accountStatus: 'active', collection: 'users', id: user.id, role: 'learner' }

    await importList('fehlen,verb,', 'mieten,verb,wohnen;banken', 'wohnen,verb,wohnen', 'kommen,verb,mobilitaet', 'zahlen,verb,banken', 'Miete,noun,wohnen')
    // An entry that left the list, and one whose word was archived since: neither counts.
    await importList('mieten,verb,wohnen;banken', 'wohnen,verb,wohnen', 'kommen,verb,mobilitaet', 'zahlen,verb,banken', 'Miete,noun,wohnen')
    await payload.update({ collection: 'words', data: { lifecycleStatus: 'archived' } as never, id: id.zahlen, overrideAccess: true })
  }, 180_000)

  afterAll(async () => {
    await close?.()
    rmSync(directory, { force: true, recursive: true })
  })

  test('the list words: active entries matched to an active word, with their exam topics', async () => {
    const { PayloadExamWords } = await import('./repository')
    const list = new PayloadExamWords(async () => payload)

    expect((await list.findListWords()).sort((a, b) => a.wordId - b.wordId)).toEqual(
      [
        { topics: ['mobilitaet'], wordId: id.kommen },
        { topics: ['wohnen'], wordId: id.wohnen },
        { topics: ['wohnen', 'banken'], wordId: id.mieten },
      ].sort((a, b) => a.wordId - b.wordId),
    )
    expect(await list.findWordCards([id.wohnen, id.kommen])).toEqual([
      { english: 'wohnen in English', headword: 'wohnen', id: id.wohnen, slug: 'wohnen', bangla: 'বাংলা অর্থ' },
      { english: 'kommen in English', headword: 'kommen', id: id.kommen, slug: 'kommen', bangla: null },
    ])
  })

  test('the ids of the list words alone, in path order, for the exam path', async () => {
    const { PayloadExamWords } = await import('./repository')
    expect(await new PayloadExamWords(async () => payload).findListWordIds()).toEqual([id.kommen, id.wohnen, id.mieten])
  })

  test('a word on the list: its topics, those of both its entries; null for a word the list lacks', async () => {
    const { PayloadExamWords } = await import('./repository')
    const list = new PayloadExamWords(async () => payload)
    const entry = async (key: string, data: Record<string, unknown>) =>
      ((await payload.create({
        collection: 'exam-list-entries',
        data: { _status: 'published', exam: 'dtz-b1', importKey: key, lemma: key, lifecycleStatus: 'active', wordType: 'verb', ...data } as never,
        overrideAccess: true,
      })) as { id: number }).id
    const added = [
      // A second entry for one word (a doubt settled twice).
      await entry('second-kommen', { topics: ['banken'], word: id.kommen }),
      // A draft, and another exam's list: neither is on this list.
      await entry('draft-sein', { _status: 'draft', topics: ['banken'], word: id.sein }),
      await entry('other-gehen', { exam: 'lid', topics: ['wohnen'], word: id.gehen }),
    ]
    try {
      expect((await list.findTopicsOf('kommen'))?.sort()).toEqual(['banken', 'mobilitaet'])
      expect((await list.findTopicsOf('mieten'))?.sort()).toEqual(['banken', 'wohnen'])
      // Left the list, its word archived since, a draft, another exam's, and no such word.
      for (const slug of ['fehlen', 'zahlen', 'sein', 'gehen', 'nirgends']) expect(await list.findTopicsOf(slug)).toBeNull()
      expect(await new PayloadExamWords(async () => payload, 'lid').findTopicsOf('gehen')).toEqual(['wohnen'])
    } finally {
      for (const each of added) await payload.delete({ collection: 'exam-list-entries', id: each, overrideAccess: true })
    }
  })

  test('a word on the list without a topic has none', async () => {
    const { PayloadExamWords } = await import('./repository')
    await importList('fehlen,verb,', 'mieten,verb,wohnen;banken', 'wohnen,verb,wohnen', 'kommen,verb,mobilitaet', 'zahlen,verb,banken', 'Miete,noun,wohnen')
    try {
      expect(await new PayloadExamWords(async () => payload).findTopicsOf('fehlen')).toEqual([])
    } finally {
      await importList('mieten,verb,wohnen;banken', 'wohnen,verb,wohnen', 'kommen,verb,mobilitaet', 'zahlen,verb,banken', 'Miete,noun,wohnen')
    }
  })

  test('the exam path is off by default and kept in the exam profile', async () => {
    const { PayloadExamProfiles } = await import('../profile-repository')
    const profiles = new PayloadExamProfiles(learner, async () => payload)

    expect(await profiles.findExamPath()).toBe(false)
    await profiles.setExamPath(true)
    await profiles.saveProfile({ examDate: null, minutesPerDay: 30 })
    expect(await profiles.findExamPath()).toBe(true)
    expect(await profiles.find()).toMatchObject({ minutesPerDay: 30 })
    await profiles.setExamPath(false)
    expect(await profiles.findExamPath()).toBe(false)
  })

  test('with the exam path on, the next review brings the list words in path order, added how: exam path', async () => {
    const [{ PayloadExamWords }, { PayloadContentIndex, PayloadVocabularyRepository }, { PayloadCardFacts, PayloadReviewCards }, { ReviewEngine }] =
      await Promise.all([import('./repository'), import('@/features/learning/repository'), import('@/features/learning/review-repository'), import('@/features/learning/review-engine')])
    const examPath = (await new PayloadExamWords(async () => payload).findListWords()).map(({ wordId }) => wordId)
    const vocabulary = new PayloadVocabularyRepository(learner, async () => payload)
    const context: Extract<LearnerContext, { kind: 'learner' }> = {
      dailyNewWordLimit: 2,
      examPath,
      id: learner.id,
      kind: 'learner',
      options: { ...defaultLearningSetup.options, batchPath: true },
    }
    const engine = new ReviewEngine({
      cards: new PayloadReviewCards(learner, async () => payload),
      content: new PayloadContentIndex(async () => payload),
      facts: new PayloadCardFacts(),
      scheduler: new FakeScheduler(),
      vocabulary,
    })

    const session = await engine.start(context, NOW)

    expect([...new Set(session.cards.map(({ wordId }) => wordId))]).toEqual([id.kommen, id.wohnen])
    expect((await vocabulary.findByLearner(learner.id)).map(({ addedHow, wordId }) => [wordId, addedHow])).toEqual([
      [id.kommen, 'exam-path'],
      [id.wohnen, 'exam-path'],
    ])
  })

  /** A session of the test's learner, with these exams. */
  const sessionWith = (exams: string[]): Session =>
    ({
      profile: null,
      user: { ...learner, addressConfirmed: true, displayName: 'Exam Learner', email: 'exam-words145@example.com', exams, features: [], startPage: 'home', supportMode: 'en', uiLocale: 'en' },
    }) as Session

  test('the exam path is only for an account with the exam feature, whatever its exam profile says', async () => {
    const [{ PayloadExamProfiles }, { examPathFor }] = await Promise.all([import('../profile-repository'), import('./exam-path.server')])
    await new PayloadExamProfiles(learner, async () => payload).setExamPath(true)

    expect(await examPathFor(sessionWith([]), async () => payload)).toBeUndefined()
    expect(await examPathFor(sessionWith(['dtz-b1']), async () => payload)).toEqual([id.kommen, id.wohnen, id.mieten])
  })

  test('the badges of a word page: only for an account with an exam, which is not even asked otherwise', async () => {
    const { wordExamListsFor } = await import('./word-exam-lists.server')
    const asked = async (): Promise<Payload> => {
      throw new Error('asked the database')
    }

    expect(await wordExamListsFor(null, 'kommen', asked)).toBeNull()
    expect(await wordExamListsFor(sessionWith([]).user, 'kommen', asked)).toBeNull()
    expect(await wordExamListsFor({ ...sessionWith(['dtz-b1']).user, accountStatus: 'disabled' } as never, 'kommen', asked)).toBeNull()
  })

  test("the badges of a word page: the first topic in the exam's order, and none for a word off the list", async () => {
    const { wordExamListsFor } = await import('./word-exam-lists.server')
    const badges = (slug: string) => wordExamListsFor(sessionWith(['dtz-b1']).user, slug, async () => payload)

    expect(await badges('kommen')).toEqual([{ exam: 'dtz-b1', href: '/exams/dtz-b1/words/mobilitaet' }])
    // Listed as "wohnen;banken"; Banken comes first in the exam's topics.
    expect(await badges('mieten')).toEqual([{ exam: 'dtz-b1', href: '/exams/dtz-b1/words/banken' }])
    expect(await badges('sein')).toBeNull()
  })

  test('the badges of a word page: one per exam whose list has the word, "Other topics" for a word without one, no link where the exam has no words page', async () => {
    const { wordExamListsFor } = await import('./word-exam-lists.server')
    const other = (await payload.create({
      collection: 'exam-list-entries',
      data: { _status: 'published', exam: 'lid', importKey: 'lid-fehlen', lemma: 'fehlen', lifecycleStatus: 'active', topics: [], word: id.fehlen, wordType: 'verb' } as never,
      overrideAccess: true,
    })) as { id: number }
    await importList('fehlen,verb,', 'mieten,verb,wohnen;banken', 'wohnen,verb,wohnen', 'kommen,verb,mobilitaet', 'zahlen,verb,banken', 'Miete,noun,wohnen')
    try {
      expect(await wordExamListsFor(sessionWith(['lid', 'dtz-b1']).user, 'fehlen', async () => payload)).toEqual([
        { exam: 'dtz-b1', href: '/exams/dtz-b1/words/other' },
        { exam: 'lid', href: null },
      ])
      expect(await wordExamListsFor(sessionWith(['lid']).user, 'kommen', async () => payload)).toBeNull()
    } finally {
      await payload.delete({ collection: 'exam-list-entries', id: other.id, overrideAccess: true })
      await importList('mieten,verb,wohnen;banken', 'wohnen,verb,wohnen', 'kommen,verb,mobilitaet', 'zahlen,verb,banken', 'Miete,noun,wohnen')
    }
  })

  test('two tabs end the same quick check at once: each ticked word becomes known once; without its answers, nothing', async () => {
    const [{ PayloadExamWords }, { InMemoryPlacementWords }, { ExamWordsService }, { LearningEngine }, { PayloadContentIndex, PayloadVocabularyRepository }, { PayloadReviewCards }] =
      await Promise.all([
        import('./repository'),
        import('@/features/placement-test/in-memory'),
        import('./service'),
        import('@/features/learning/engine'),
        import('@/features/learning/repository'),
        import('@/features/learning/review-repository'),
      ])
    const vocabulary = new PayloadVocabularyRepository(learner, async () => payload)
    const learning = new LearningEngine({
      content: new PayloadContentIndex(async () => payload),
      reviews: new PayloadReviewCards(learner, async () => payload),
      vocabulary,
    })
    const placement = new InMemoryPlacementWords(
      Object.entries(id).map(([lemma, wordId], index) => ({ batch: 1, headword: lemma, id: wordId, meanings: [`${lemma} in English`], rank: index + 1, wordType: 'verb' as const })),
    )
    const service = new ExamWordsService({ list: new PayloadExamWords(async () => payload), placement, secret: 'a secret of the tests' })
    const context: LearnerContext = { dailyNewWordLimit: 20, id: learner.id, kind: 'learner', options: defaultLearningSetup.options }
    const asked = await service.questions(await learning.load(context), learner.id, [id.mieten], { language: 'en', now: NOW })
    if (asked === 'invalid') throw new Error('refused')
    const check = { answers: asked.questions.map(({ wordId }) => ({ choice: 'mieten in English', wordId })), ticked: [id.mieten], token: asked.token }

    expect(await service.finish(learning, learner.id, { ...check, answers: [] }, NOW)).toBe('invalid')
    expect((await vocabulary.findEntry(learner.id, id.mieten))).toBeNull()

    const [one, other] = await Promise.all([service.finish(learning, learner.id, check, NOW), service.finish(learning, learner.id, check, NOW)])
    expect(one).toEqual({ known: 1, takenBack: [] })
    expect(other).toEqual({ known: 1, takenBack: [] })
    expect((await vocabulary.findByLearner(learner.id)).filter(({ wordId }) => wordId === id.mieten)).toMatchObject([{ known: true }])
  })
})
