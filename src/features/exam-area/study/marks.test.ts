import { describe, expect, test } from 'vitest'

import { fixtureStudySource } from './fixture'
import { InMemoryStudyMarks, StudyMarkService } from './marks'

const reader = { id: 7 }
const service = (marks = new InMemoryStudyMarks()) => ({ marks, service: new StudyMarkService(() => marks, fixtureStudySource()) })

describe('studied marks (#195)', () => {
  test('marks a study letter as studied, once however often it is asked, and takes the mark away', async () => {
    const { marks, service: studied } = service()

    expect(await studied.setStudied({ key: 'heizung', studied: true }, reader)).toBe('studied')
    expect(await studied.setStudied({ key: 'heizung', studied: true }, reader)).toBe('studied')
    expect(await marks.studied(7)).toEqual(['heizung'])

    expect(await studied.setStudied({ key: 'heizung', studied: false }, reader)).toBe('unstudied')
    expect(await marks.studied(7)).toEqual([])
  })

  test('keeps marks apart by learner', async () => {
    const { marks, service: studied } = service()
    await studied.setStudied({ key: 'kurs', studied: true }, reader)
    expect(await marks.studied(8)).toEqual([])
  })

  test('refuses a visitor and a letter that does not exist, and writes nothing', async () => {
    const { marks, service: studied } = service()

    expect(await studied.setStudied({ key: 'heizung', studied: true }, null)).toBe('visitor')
    expect(await studied.setStudied({ key: 'nope', studied: true }, reader)).toBe('error')
    expect(await marks.studied(7)).toEqual([])
  })
})
