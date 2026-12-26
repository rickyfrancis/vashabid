import { beforeEach, describe, expect, test, vi } from 'vitest'

import { LearningEngine } from './engine'
import { InMemoryContentIndex, InMemoryReviewStates, InMemoryVocabularyRepository } from './in-memory'

const mocks = vi.hoisted(() => ({
  findPublishedWordId: vi.fn(),
  getSession: vi.fn(),
  revalidatePath: vi.fn(),
}))

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))
vi.mock('@/features/auth/session.server', () => ({ getSession: mocks.getSession }))

const engine = new LearningEngine({
  content: new InMemoryContentIndex([{ batch: 1, id: 4, rank: 4 }]),
  reviews: new InMemoryReviewStates(),
  vocabulary: new InMemoryVocabularyRepository(),
})

vi.mock('./learner-state.server', () => ({
  actingUser: (session: { user: { id: number } }) => ({ ...session.user, collection: 'users' }),
  findPublishedWordId: mocks.findPublishedWordId,
  learningEngineFor: () => engine,
}))

const { addToVocabulary } = await import('./vocabulary-actions')

function form(fields: Record<string, string>): FormData {
  const data = new FormData()
  for (const [name, value] of Object.entries(fields)) data.set(name, value)
  return data
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.findPublishedWordId.mockResolvedValue(4)
  mocks.getSession.mockResolvedValue({ user: { id: 7 } })
})

describe('addToVocabulary', () => {
  test('after adding a word, the batch list and batch pages are revalidated in every locale', async () => {
    const result = await addToVocabulary({ status: 'not-in-vocabulary' }, form({ slug: 'sein' }))

    expect(result).toEqual({ status: 'learning' })
    // The route pattern with `layout` covers the list and every batch page, in every locale.
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/(frontend)/[locale]/batches', 'layout')
  })

  test.each(['false', 'true'])("the word page is revalidated, so its review status is right without a reload (known=%s)", async (known) => {
    await addToVocabulary({ status: 'not-in-vocabulary' }, form({ known, slug: 'sein' }))

    expect(mocks.revalidatePath).toHaveBeenCalledWith('/(frontend)/[locale]/words/[slug]', 'page')
  })

  test('a visitor or a failed save revalidates nothing', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    expect(await addToVocabulary({ status: 'visitor' }, form({ slug: 'sein' }))).toEqual({
      status: 'visitor',
    })

    mocks.findPublishedWordId.mockResolvedValueOnce(null)
    expect(await addToVocabulary({ status: 'not-in-vocabulary' }, form({ slug: 'nope' }))).toEqual(
      { status: 'error' },
    )

    expect(mocks.revalidatePath).not.toHaveBeenCalled()
  })
})
