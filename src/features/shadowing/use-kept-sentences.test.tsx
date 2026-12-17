import { beforeEach, describe, expect, test, vi } from 'vitest'

import { act, renderHook, waitFor } from '@testing-library/react'
import { InMemoryShadowedSentences, InMemoryShadowingSentences } from './in-memory'
import { ShadowingService } from './service'
import { settled } from './test-support'

/** The page's side of keeping, with the real service behind the server actions and a clock that can pass midnight. */
const actions = vi.hoisted(() => ({ keepShadowedSentence: vi.fn(), rateShadowedSentence: vi.fn() }))
vi.mock('./shadowing-actions', () => actions)
const { useKeptSentences } = await import('./use-kept-sentences')

const LEARNER = { id: 7 }
const SENTENCE = 'Ich bin müde.'
let now: Date
let shadowed: InMemoryShadowedSentences
let service: ShadowingService

const keep = (input: { rating: unknown; ref: unknown }) => service.keep(input, LEARNER, now)
const rate = (input: { rating: unknown; record: unknown }) => service.rate(input, LEARNER)
const midnightPasses = () => (now = new Date('2026-12-18T00:01:00.000Z'))

beforeEach(() => {
  now = new Date('2026-12-17T23:59:00.000Z')
  shadowed = new InMemoryShadowedSentences()
  const sentence = { batch: 1, germanSentence: SENTENCE, id: 1, order: 1, ownWord: null, rank: 1, source: 'example', tokens: [] } as const
  service = new ShadowingService(new InMemoryShadowingSentences([sentence]), () => shadowed)
  actions.keepShadowedSentence.mockReset().mockImplementation(keep)
  actions.rateShadowedSentence.mockReset().mockImplementation(rate)
})

const open = () => renderHook(() => useKeptSentences()).result

describe('a sentence finished before midnight UTC and rated after it', () => {
  test('is kept once, on the day it was shadowed', async () => {
    const kept = open()
    await act(async () => kept.current.keep('example-1'))
    midnightPasses()
    await act(async () => kept.current.rate('example-1', 'hard'))
    expect(shadowed.of(7)).toEqual([{ day: '2026-12-17', rating: 'hard', sentence: SENTENCE }])
  })

  test('is so too when the learner rates it before the first save has answered', async () => {
    let answer = () => {}
    actions.keepShadowedSentence.mockImplementationOnce(async (input) => {
      const outcome = await keep(input)
      await new Promise<void>((resolve) => (answer = resolve))
      return outcome
    })
    const kept = open()
    await act(async () => kept.current.keep('example-1'))
    midnightPasses()
    await act(async () => kept.current.rate('example-1', 'ok'))
    await act(async () => kept.current.rate('example-1', 'hard'))
    expect(kept.current.ratings).toEqual({ 'example-1': 'hard' })
    await act(async () => answer())
    await waitFor(() => expect(shadowed.of(7)).toEqual([{ day: '2026-12-17', rating: 'hard', sentence: SENTENCE }]))
    expect(kept.current.unsaved).toBe(0)
  })
})

describe('a sentence whose first save failed', () => {
  test.each([
    ['has failed', async () => {}],
    ['is about to fail', undefined],
  ])('is kept once, with the rating given when it %s', async (_, failedBefore) => {
    let fail = () => {}
    actions.keepShadowedSentence.mockImplementationOnce(
      () => new Promise((_resolve, reject) => (fail = () => reject(new Error('offline')))),
    )
    const kept = open()
    await act(async () => kept.current.keep('example-1'))
    if (failedBefore) {
      await act(async () => fail())
      expect(kept.current.unsaved).toBe(1)
    }
    await act(async () => kept.current.rate('example-1', 'hard'))
    if (!failedBefore) await act(async () => fail())
    await act(settled)
    expect(shadowed.of(7)).toEqual([{ day: '2026-12-17', rating: 'hard', sentence: SENTENCE }])
    expect(kept.current.unsaved).toBe(0)
  })

  test('is kept with its rating by trying again', async () => {
    actions.keepShadowedSentence.mockResolvedValueOnce('error').mockResolvedValueOnce('error')
    const kept = open()
    await act(async () => kept.current.keep('example-1'))
    await act(async () => kept.current.rate('example-1', 'hard'))
    expect(kept.current.unsaved).toBe(1)
    expect(shadowed.count).toBe(0)
    await act(async () => kept.current.retry())
    expect(shadowed.of(7)).toEqual([{ day: '2026-12-17', rating: 'hard', sentence: SENTENCE }])
    expect(kept.current.unsaved).toBe(0)
  })
})

describe('a session that has ended', () => {
  test.each([
    ['the action', () => actions.keepShadowedSentence.mockResolvedValueOnce('visitor')],
    ['a site for members only', () => actions.keepShadowedSentence.mockRejectedValueOnce(new Error('session-ended'))],
  ])('loses nothing, when %s says so: the sentence is kept after signing in', async (_who, refuse) => {
    refuse()
    const kept = open()
    await act(async () => kept.current.keep('example-1'))
    expect([kept.current.signedOut, kept.current.unsaved]).toEqual([true, 1])

    await act(async () => kept.current.retry())
    expect([kept.current.signedOut, kept.current.unsaved]).toEqual([false, 0])
    expect(shadowed.of(7)).toEqual([{ day: '2026-12-17', rating: null, sentence: SENTENCE }])
  })
})

describe('a rating that could not be saved', () => {
  test('is tried again for the same record, after midnight too, with the last one given', async () => {
    actions.rateShadowedSentence.mockResolvedValueOnce('error')
    const kept = open()
    await act(async () => kept.current.keep('example-1'))
    await act(async () => kept.current.rate('example-1', 'hard'))
    expect(kept.current.unsaved).toBe(1)
    midnightPasses()
    await act(async () => {
      kept.current.rate('example-1', 'easy')
      kept.current.retry()
    })
    await act(settled)
    expect(shadowed.of(7)).toEqual([{ day: '2026-12-17', rating: 'easy', sentence: SENTENCE }])
    expect(kept.current.unsaved).toBe(0)
  })
})
