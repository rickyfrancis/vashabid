import { expect, test } from 'vitest'

import { nextTopic } from './next-topic'

const topics = [
  { id: 1, name: 'Artikel', slug: 'articles' },
  { id: 2, name: 'Perfekt', slug: 'perfect' },
  { id: 3, name: 'Passiv', slug: 'passive' },
]
const path = (done: number[], ready: number[], known = [1, 2, 3], withoutExercises: number[] = []) => ({
  isDone: (id: number | string) => done.includes(Number(id)),
  isReady: (id: number | string) => ready.includes(Number(id)),
  progressOf: (id: number | string) => (known.includes(Number(id)) ? { answered: 0, exactGraded: 0, exactRight: 0, exercises: withoutExercises.includes(Number(id)) ? 0 : 4 } : null),
})

test('the next topic is the first ready one that is not done', () => {
  expect(nextTopic(topics, path([1], [1, 3]), false)).toEqual({ name: 'Passiv', slug: 'passive' })
})
test('with none ready it is the first one that is not done', () => {
  expect(nextTopic(topics, path([1], []), false)).toEqual({ name: 'Perfekt', slug: 'perfect' })
})
test('a retired topic is passed over, and after the last one there is none', () => {
  expect(nextTopic(topics, path([], [], [2, 3]), false)).toMatchObject({ slug: 'perfect' })
  expect(nextTopic(topics, path([1, 2, 3], []), false)).toBeNull()
  expect(nextTopic([], path([], []), false)).toBeNull()
})
test('a topic without exercises is offered only where it can be marked as done', () => {
  const withoutFirst = path([], [1], [1, 2, 3], [1])
  expect(nextTopic(topics, withoutFirst, false)).toMatchObject({ slug: 'perfect' })
  expect(nextTopic(topics, withoutFirst, true)).toMatchObject({ slug: 'articles' })
  expect(nextTopic(topics, path([], [], [1, 2, 3], [1, 2, 3]), false)).toBeNull()
})

test('the not-done topic with the most mistake cards of the last 14 days comes first, the earlier one of two alike (#147)', () => {
  expect(nextTopic(topics, path([], [1]), false, new Map([[3, 2], [2, 2]]))).toMatchObject({ slug: 'perfect' })
  expect(nextTopic(topics, path([], [1]), false, new Map([[3, 3], [2, 2]]))).toMatchObject({ slug: 'passive' })
  // A topic that is done, retired or can't be finished here is not offered for its mistakes; then the path decides.
  expect(nextTopic(topics, path([3], [1]), false, new Map([[3, 5]]))).toMatchObject({ slug: 'articles' })
  expect(nextTopic(topics, path([], [1], [1, 2]), false, new Map([[3, 5]]))).toMatchObject({ slug: 'articles' })
  expect(nextTopic(topics, path([], [1], [1, 2, 3], [3]), false, new Map([[3, 5]]))).toMatchObject({ slug: 'articles' })
  expect(nextTopic(topics, path([], [1]), false, new Map([[9, 5]]))).toMatchObject({ slug: 'articles' })
})
