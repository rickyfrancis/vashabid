// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { loadExampleCatalogue } from '@/lib/lid-import/load'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi, type ApiAccount } from '@/test/rest-api'
import type { LidService } from './service'

vi.hoisted(() => Object.assign(process.env, { API_RATE_LIMIT: '1000', SIGNUP_RATE_LIMIT: '1000' }))

/** Question cards, quizzes and the state filter of "Leben in Deutschland" (#152), on a real Postgres with the invented example. */
describe.skipIf(!process.env.DATABASE_URL)('"Leben in Deutschland": cards and the state filter (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let api: ReturnType<typeof restApi>
  let learner: ApiAccount
  let other: ApiAccount
  let made = 0
  let serviceOf: (account: ApiAccount) => LidService
  let id: Record<string, number>
  const media = mkdtempSync(path.join(tmpdir(), 'lid-media-'))
  const mediaDirBefore = process.env.MEDIA_DIR
  const morning = new Date('2026-12-18T09:00:00Z')
  const later = (minutes: number) => new Date(morning.getTime() + minutes * 60_000)

  beforeAll(async () => {
    process.env.MEDIA_DIR = media
    ;({ close, payload } = await realPayload('lid_cards'))
    api = restApi(payload)
    await loadExampleCatalogue(payload)
    const { docs } = await payload.find({ collection: 'lid-questions', depth: 0, overrideAccess: true, pagination: false })
    id = Object.fromEntries(docs.map(({ id: each, importKey }) => [importKey, each]))
    const { lidServiceFor } = await import('./service')
    serviceOf = (account) => lidServiceFor({ accountStatus: 'active', id: account.id, role: 'learner' }, async () => payload)
  }, 180_000)
  afterAll(async () => {
    await close?.()
    rmSync(media, { force: true, recursive: true })
    if (mediaDirBefore === undefined) delete process.env.MEDIA_DIR
    else process.env.MEDIA_DIR = mediaDirBefore
  })
  beforeEach(async () => {
    made += 1
    learner = await api.account(`lid-learner-${made}`, 'learner')
    other = await api.account(`lid-other-${made}`, 'learner')
  })

  const questionsOf = (views: { question: { id: number } }[]) => views.map(({ question }) => question.id).sort((a, b) => a - b)
  const general = () => Object.entries(id).flatMap(([key, each]) => (key.startsWith('allgemein-') ? [each] : []))

  test('without a state only general questions are asked; with one, its own too, never another state’s', async () => {
    const service = serviceOf(learner)
    expect(questionsOf((await service.cards(morning)).cards)).toEqual(general().sort((a, b) => a - b))
    expect(await service.quiz('bundesland', Math.random)).toEqual([])
    expect(await service.checkQuestion(id['bayern-1'], 'c', morning)).toBeNull()

    await service.saveSettings({ date: '2027-03-01', state: 'bayern' })
    expect(await service.settings()).toEqual({ date: '2027-03-01', state: 'bayern' })
    expect((await service.cards(later(1))).cards.map(({ question }) => question.id)).toContain(id['bayern-1'])
    expect((await service.quiz('bundesland', Math.random)).map(({ id: each }) => each)).toEqual([id['bayern-1']])
    expect(await service.checkQuestion(id['bayern-1'], 'c', morning)).toMatchObject({ isRight: true, right: 'c' })
    expect(await service.checkQuestion(id['baden-wuerttemberg-1'], 'b', morning)).toBeNull()
    expect(await service.picture(id['baden-wuerttemberg-1'])).toBeNull()
    // Nobody else's settings changed.
    expect(await serviceOf(other).settings()).toEqual({ date: null, state: null })
  })

  test('a quiz asks a topic’s questions without the key; checking gives the right option and the explanation', async () => {
    const service = serviceOf(learner)
    const quiz = await service.quiz('staat', Math.random)
    expect(quiz.map(({ id: each }) => each).sort()).toEqual([id['allgemein-2'], id['allgemein-3']].sort())
    expect(JSON.stringify(quiz)).not.toMatch(/"(answer|explanation|right)"/)
    expect(await service.checkQuestion(id['allgemein-2'], 'a', morning)).toEqual({
      explanation: { english: expect.stringContaining('Berlin'), german: expect.stringContaining('Berlin') },
      given: 'a',
      isRight: false,
      right: 'd',
    })
    expect(await service.checkQuestion(id['allgemein-3'], 'b', morning)).toEqual({ explanation: null, given: 'b', isRight: true, right: 'b' })
    expect(await service.checkQuestion(id['allgemein-3'], 'x', morning)).toBeNull()
    const picture = await service.picture(id['allgemein-4'])
    expect(picture?.type).toBe('image/png')
    expect(picture?.bytes.length).toBeGreaterThan(100)
    const [withPicture] = (await service.quiz('gesellschaft', () => 0)).filter(({ picture: shown }) => shown)
    expect(withPicture.picture).toEqual({ alt: expect.stringContaining('gelber Kasten'), credit: 'Vashabid' })
  })

  test('new question cards come ten a day; a card is answered once, "I know this" only right at once, and a known card goes', async () => {
    const service = serviceOf(learner)
    await service.saveSettings({ date: null, state: 'bayern' })
    const { cards } = await service.cards(morning)
    expect(cards).toHaveLength(9)
    expect(JSON.stringify(cards)).not.toMatch(/"(answer|explanation|right)"/)
    // Later the same day: the same cards, no new ones.
    expect((await service.cards(later(1))).cards).toHaveLength(9)

    const first = cards.find(({ question }) => question.id === id['allgemein-2'])!
    expect(await service.checkCard(first.card, 'a', morning)).toMatchObject({ isRight: false, right: 'd' })
    // Wrong: no "I know this", and whatever the page says the card counts as again.
    expect(await service.rateCard(first.card, 'a', 'known', 0, morning)).toBe('refused')
    expect(await service.rateCard(first.card, 'a', 'easy', 0, morning)).toBe('recorded')
    expect(await service.rateCard(first.card, 'a', 'easy', 0, morning)).toBe('already-recorded')

    const second = cards.find(({ question }) => question.id === id['allgemein-3'])!
    expect(await service.rateCard(second.card, 'b', 'known', 0, morning)).toBe('recorded')
    const { cards: left } = await service.cards(later(30))
    expect(left.map(({ question }) => question.id)).toContain(id['allgemein-2'])
    expect(left.map(({ question }) => question.id)).not.toContain(id['allgemein-3'])
    expect((await service.readiness()).known).toBe(1)

    // Another learner's card is no card of theirs.
    expect(await serviceOf(other).checkCard(first.card, 'd', morning)).toBeNull()
    expect(await serviceOf(other).rateCard(first.card, 'd', 'good', 1, morning)).toBe('refused')

    const { docs: logs } = await payload.find({ collection: 'review-logs', depth: 0, overrideAccess: true, where: { card: { in: [first.card, second.card] } } })
    expect(logs.map(({ question, rating }) => [question, rating]).sort()).toEqual([[id['allgemein-2'], 'again'], [id['allgemein-3'], 'easy']].sort())
  })

  test('a question that leaves the catalogue no longer comes up', async () => {
    const service = serviceOf(learner)
    const { cards } = await service.cards(morning)
    await payload.update({ collection: 'lid-questions', data: { lifecycleStatus: 'archived' }, id: id['allgemein-5'], overrideAccess: true })
    try {
      expect(cards.map(({ question }) => question.id)).toContain(id['allgemein-5'])
      expect((await service.cards(later(1))).cards.map(({ question }) => question.id)).not.toContain(id['allgemein-5'])
      expect(await service.checkQuestion(id['allgemein-5'], 'a', morning)).toBeNull()
    } finally {
      await payload.update({ collection: 'lid-questions', data: { lifecycleStatus: 'active' }, id: id['allgemein-5'], overrideAccess: true })
    }
  })
})
