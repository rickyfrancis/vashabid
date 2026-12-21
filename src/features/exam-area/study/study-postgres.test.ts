// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { FakeScheduler } from '@/features/learning/fake-scheduler'
import { PayloadReviewCards } from '@/features/learning/review-repository'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { StudyMarkService } from './marks'
import { PayloadStudyMarks } from './marks-repository'
import { fixtureStudySource } from './fixture'
import { PracticePhraseService } from './practise-phrase'

/** The studied marks and "Practise this phrase" (#195) on a real Postgres, in a database of their own that is dropped after. */
const url = process.env.DATABASE_URL

describe.skipIf(!url)('study letters in the database (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let phrase: number
  const learners: { accountStatus: 'active'; collection: 'users'; id: number; role: 'learner' }[] = []

  async function newLearner() {
    const user = await payload.create({
      collection: 'users',
      data: { accountStatus: 'active', displayName: 'Study learner', email: `study195-${learners.length}-${Date.now()}@example.com`, password: 'a-long-enough-password', role: 'learner', uiLocale: 'en' } as never,
      overrideAccess: true,
    })
    const learner = { accountStatus: 'active' as const, collection: 'users' as const, id: user.id, role: 'learner' as const }
    learners.push(learner)
    return learner
  }

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('study195'))
    phrase = (
      await payload.create({
        collection: 'exam-phrases',
        data: { _status: 'published', english: 'Could you please …', example: 'Könnten Sie mir bitte helfen?', german: 'Könnten Sie mir bitte …', purpose: 'ask-information', register: 'formal' } as never,
        overrideAccess: true,
      })
    ).id
  }, 180_000)

  afterAll(async () => {
    await close?.()
  })

  test('a studied mark is kept once, read back and taken away, for the learner only', async () => {
    const [learner, other] = [await newLearner(), await newLearner()]
    const marks = new PayloadStudyMarks(learner, async () => payload)
    const service = new StudyMarkService(() => marks, fixtureStudySource())

    expect(await service.setStudied({ key: 'heizung', studied: true }, learner)).toBe('studied')
    await service.setStudied({ key: 'heizung', studied: true }, learner)
    await service.setStudied({ key: 'kurs', studied: true }, learner)
    expect((await marks.studied(learner.id)).sort()).toEqual(['heizung', 'kurs'])
    expect(await new PayloadStudyMarks(other, async () => payload).studied(other.id)).toEqual([])
    await expect(marks.studied(other.id)).rejects.toThrow()

    await service.setStudied({ key: 'kurs', studied: false }, learner)
    expect(await marks.studied(learner.id)).toEqual(['heizung'])
  })

  test('Practise this phrase makes one phrase card that is due now, and brings an existing one forward', async () => {
    const learner = await newLearner()
    const cards = new PayloadReviewCards(learner, async () => payload)
    const service = new PracticePhraseService(() => cards, async () => phrase, new FakeScheduler(), fixtureStudySource())
    const now = new Date('2026-12-21T10:00:00Z')

    expect(await service.practise({ letterKey: 'heizung', phraseKey: 'koennten-sie' }, learner, now)).toBe('due')
    expect((await cards.findDue(learner.id, now)).map((card) => card.wordId)).toEqual([phrase])

    // Later answered: due far away. Practising again brings it back, and it stays one card.
    const [card] = await cards.findPhraseCards(learner.id)
    const later = new Date('2027-02-01T00:00:00Z')
    await cards.recordAnswer(learner.id, { after: { ...card.scheduling, due: later }, before: card.scheduling, cardId: card.id, rating: 'good', reviewedAt: now, subject: 'phrase', wordId: card.wordId })
    expect(await cards.findDue(learner.id, now)).toEqual([])

    await service.practise({ letterKey: 'heizung', phraseKey: 'koennten-sie' }, learner, now)
    expect(await cards.findPhraseCards(learner.id)).toHaveLength(1)
    expect((await cards.findDue(learner.id, now)).map((due) => due.wordId)).toEqual([phrase])
  })
})
