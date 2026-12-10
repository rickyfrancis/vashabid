import { describe, expect, test } from 'vitest'

import { InMemoryReadMarks, ReadMarkService } from './read-marks'

const LEARNER = { id: 7 }
const OTHER = { id: 8 }
/** Reading sentences 1–3 are published and active; 9 is not (archived, or never was). */
const findSentence = async (id: number) => ([1, 2, 3].includes(id) ? id : null)

function setup() {
  const marks = new InMemoryReadMarks()
  return { marks, service: new ReadMarkService(() => marks, findSentence) }
}

describe('marking a reading sentence read', () => {
  test('a learner marks a sentence read, then unread; only their own marks change', async () => {
    const { marks, service } = setup()

    expect(await service.setRead({ read: true, sentenceId: 2 }, LEARNER)).toBe('read')
    expect(await service.setRead({ read: true, sentenceId: 3 }, OTHER)).toBe('read')
    expect(await marks.findRead(7, [1, 2, 3])).toEqual([2])

    expect(await service.setRead({ read: false, sentenceId: 2 }, LEARNER)).toBe('unread')
    expect(await marks.findRead(7, [1, 2, 3])).toEqual([])
    expect(await marks.findRead(8, [1, 2, 3])).toEqual([3])
  })

  test('marking twice (a double click) keeps one mark; unmarking an unread sentence changes nothing', async () => {
    const { marks, service } = setup()

    await Promise.all([
      service.setRead({ read: true, sentenceId: 1 }, LEARNER),
      service.setRead({ read: true, sentenceId: 1 }, LEARNER),
    ])
    expect(marks.count(7)).toBe(1)
    expect(await service.setRead({ read: false, sentenceId: 3 }, LEARNER)).toBe('unread')
    expect(marks.count(7)).toBe(1)
  })

  test('a visitor (or a learner whose session expired) is asked to sign in; nothing is kept', async () => {
    const { marks, service } = setup()

    expect(await service.setRead({ read: true, sentenceId: 1 }, null)).toBe('visitor')
    expect(marks.count(7)).toBe(0)
  })

  test('a sentence that is not a published, active reading sentence is an error', async () => {
    const { marks, service } = setup()

    expect(await service.setRead({ read: true, sentenceId: 9 }, LEARNER)).toBe('error')
    expect(await service.setRead({ read: true, sentenceId: Number.NaN }, LEARNER)).toBe('error')
    expect(marks.count(7)).toBe(0)
  })
})
