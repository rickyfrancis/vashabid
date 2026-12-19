import { describe, expect, it } from 'vitest'
import { homeCardTypes, personalHome } from './personal-home'

const now = new Date('2026-03-10T12:00:00Z')
const day = (date: string, reviews = 1) => ({ day: date, reviews })

describe('personalHome', () => {
  it('leads to the review when cards are due', () => {
    expect(personalHome({ due: 12, exam: false, now, reviewDays: [] })).toEqual({
      continue: { count: 12, kind: 'review' },
      figures: { due: 12, last7: 0, streak: 0 },
    })
  })

  it('leads to the batches when nothing is due', () => {
    expect(personalHome({ due: 0, exam: false, now, reviewDays: [] }).continue).toEqual({ kind: 'browse' })
  })

  it('leads an exam account to its Today first, whatever is due', () => {
    expect(personalHome({ due: 12, exam: true, now, reviewDays: [] }).continue).toEqual({ kind: 'today' })
  })

  it('has no figures when they could not be read', () => {
    expect(personalHome({ due: null, exam: false, now, reviewDays: [] })).toEqual({ continue: { kind: 'browse' }, figures: null })
  })

  it('counts the seven UTC days ending today, and the streak', () => {
    const reviewDays = [day('2026-03-03', 100), day('2026-03-04'), day('2026-03-08', 3), day('2026-03-09', 4), day('2026-03-10', 7)]
    expect(personalHome({ due: 1, exam: false, now, reviewDays }).figures).toEqual({ due: 1, last7: 15, streak: 3 })
  })
})

describe('homeCardTypes', () => {
  const words = ['meaning', 'gender-and-plural', 'principal-parts']

  it('counts the word cards, and others only with their option on; never question cards', () => {
    expect(homeCardTypes({ collocationCards: false })).toEqual(words)
    expect(homeCardTypes({ collocationCards: true, formCards: true })).toEqual([...words, 'collocation', 'present-forms', 'pattern'])
    expect(homeCardTypes({ collocationCards: false, exam: {} as never })).toEqual([...words, 'phrase', 'mistake'])
  })
})
