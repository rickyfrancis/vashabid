import { beforeEach, expect, test } from 'vitest'

import { emptyDraft, keepDraft, keyOf, readDraft, withAside, withEarlier } from './draft'

const written = (text: string) => ({ text, ticks: [true, false, false, false] })

beforeEach(() => localStorage.clear())

test('texts set aside come back one after the other, and none is lost (#264)', () => {
  const one = withAside(written('eins'), emptyDraft())
  expect(one).toEqual({ ...emptyDraft(), earlier: [written('eins')] })
  let draft = { ...withAside({ ...one, text: 'zwei' }, emptyDraft()), text: 'drei' }
  const seen = [draft.text]
  for (let press = 0; press < 3; press += 1) {
    draft = withEarlier(draft) as typeof draft
    seen.push(draft.text)
    expect(draft.earlier).toHaveLength(2)
  }
  expect(seen).toEqual(['drei', 'zwei', 'eins', 'drei'])
  expect(withEarlier(one)).toEqual(written('eins'))
})

test('they are kept on the device, and what is no text there is left out', () => {
  const draft = { ...written('neu'), earlier: [written('alt')] }
  expect(keepDraft(7, 'a', draft)).toBe(true)
  expect(readDraft(7, 'a')).toEqual(draft)
  localStorage.setItem(keyOf(7, 'a'), JSON.stringify({ ...written('neu'), earlier: [5, null, { text: 5 }] }))
  expect(readDraft(7, 'a')).toEqual(written('neu'))
})
