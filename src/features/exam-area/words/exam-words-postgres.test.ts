// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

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

    expect(await list.hasList()).toBe(true)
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

  test('the exam path is off by default and kept in the exam profile', async () => {
    const { PayloadExamProfiles } = await import('../profile-repository')
    const profiles = new PayloadExamProfiles(learner, async () => payload)

    expect(await profiles.findExamPath()).toBe(false)
    await profiles.setExamPath(true)
    await profiles.saveProfile({ examDate: null, focus: true, minutesPerDay: 30 })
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
})
