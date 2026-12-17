import { expect, test } from 'vitest'

import { nextTopic } from './next-topic'

const topics = [
  { id: 1, name: 'Artikel', slug: 'articles' },
  { id: 2, name: 'Perfekt', slug: 'perfect' },
  { id: 3, name: 'Passiv', slug: 'passive' },
]
const path = (done: number[], ready: number[], known = [1, 2, 3]) => ({
  isDone: (id: number | string) => done.includes(Number(id)),
  isReady: (id: number | string) => ready.includes(Number(id)),
  progressOf: (id: number | string) => (known.includes(Number(id)) ? { answered: 0, exactGraded: 0, exactRight: 0, exercises: 0 } : null),
})

test('the next topic is the first ready one that is not done', () => {
  expect(nextTopic(topics, path([1], [1, 3]))).toEqual({ name: 'Passiv', slug: 'passive' })
})
test('with none ready it is the first one that is not done', () => {
  expect(nextTopic(topics, path([1], []))).toEqual({ name: 'Perfekt', slug: 'perfect' })
})
test('a retired topic is passed over, and after the last one there is none', () => {
  expect(nextTopic(topics, path([], [], [2, 3]))).toMatchObject({ slug: 'perfect' })
  expect(nextTopic(topics, path([1, 2, 3], []))).toBeNull()
  expect(nextTopic([], path([], []))).toBeNull()
})
