import { describe, expect, test } from 'vitest'

import { FakeScheduler } from '@/features/learning/fake-scheduler'
import { InMemoryReviewCards } from '@/features/learning/in-memory'
import { PracticePhraseService } from './practise-phrase'

const now = new Date('2026-12-21T10:00:00Z')
const phraseIds: Record<string, number> = { 'Könnten Sie mir bitte …': 31 }
const setup = () => {
  const cards = new InMemoryReviewCards()
  const service = new PracticePhraseService(() => cards, async (german) => phraseIds[german] ?? null, new FakeScheduler())
  return { cards, service }
}

describe('Practise this phrase (#195)', () => {
  test('makes the learner a phrase card that is due now when they have none', async () => {
    const { cards, service } = setup()

    expect(await service.practise('Könnten Sie mir bitte …', { id: 7 }, now)).toBe('due')

    const [card, ...rest] = await cards.findPhraseCards(7)
    expect(rest).toEqual([])
    expect(card).toMatchObject({ cardType: 'phrase', wordId: 31 })
    expect((await cards.findDue(7, now)).map(({ wordId }) => wordId)).toEqual([31])
  })

  test('brings the card they have forward, and keeps one card per phrase and learner', async () => {
    const { cards, service } = setup()
    await service.practise('Könnten Sie mir bitte …', { id: 7 }, now)
    const [card] = await cards.findPhraseCards(7)
    card.scheduling.due = new Date('2027-01-30T00:00:00Z')
    await cards.recordAnswer(7, { after: card.scheduling, before: card.scheduling, cardId: card.id, rating: 'good', reviewedAt: now, subject: 'phrase', wordId: 31 })
    expect(await cards.findDue(7, now)).toEqual([])

    await service.practise('Könnten Sie mir bitte …', { id: 7 }, now)

    expect(await cards.findPhraseCards(7)).toHaveLength(1)
    expect(await cards.findDue(7, now)).toHaveLength(1)
  })

  test('says so for a visitor and for a phrase that is not given, and makes no card', async () => {
    const { cards, service } = setup()
    expect(await service.practise('Könnten Sie mir bitte …', null, now)).toBe('visitor')
    expect(await service.practise('Unbekannt', { id: 7 }, now)).toBe('error')
    expect(await cards.findPhraseCards(7)).toEqual([])
  })
})
