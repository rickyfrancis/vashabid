import { expect, test } from 'vitest'

import { render } from '@/test/render'
import { ForgetOldLetters } from './forget-old-letters'

test('a page of the site removes the letters that stayed in this browser for too long', () => {
  const kept = (at: number) => JSON.stringify({ at, base: 'r0', builtOn: {}, letter: { plan: { closing: '', greeting: '', points: ['', '', '', ''] }, text: 'x' }, revision: 'r1', task: 1, words: 1 })
  const day = 24 * 60 * 60_000
  localStorage.setItem(`vashabid-letter-1-1-${'a'.repeat(16)}`, kept(Date.now() - 31 * day))
  localStorage.setItem(`vashabid-letter-1-2-${'a'.repeat(16)}`, kept(Date.now() - 29 * day))
  render(<ForgetOldLetters />)
  expect(Object.keys(localStorage)).toEqual([`vashabid-letter-1-2-${'a'.repeat(16)}`])
})
