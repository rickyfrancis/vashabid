import { describe, expect, test } from 'vitest'

import { toExerciseCredit, toExplanationCredit } from './view-model'

describe("an explanation's credit", () => {
  test('is the title, link and license of the page it comes from', () => {
    expect(
      toExplanationCredit({
        sourceLicense: ' CC BY 4.0 ',
        sourceTitle: 'telling time : Die Uhrzeiten',
        sourceUrl: 'https://coerll.utexas.edu/gg/gr/cas_04.html',
      }),
    ).toEqual({
      license: 'CC BY 4.0',
      title: 'telling time : Die Uhrzeiten',
      url: 'https://coerll.utexas.edu/gg/gr/cas_04.html',
    })
  })

  test('is none for a text of our own, and links only to https', () => {
    expect(toExplanationCredit({})).toBeNull()
    expect(toExplanationCredit({ sourceLicense: null, sourceTitle: ' ', sourceUrl: null })).toBeNull()
    expect(toExplanationCredit({ sourceTitle: 'A page', sourceUrl: 'javascript:alert(1)' })).toEqual({
      license: null,
      title: 'A page',
      url: null,
    })
  })
})

describe("an exercise's credit", () => {
  test('is its author, link and license', () => {
    expect(
      toExerciseCredit({
        sourceAuthor: 'Karl Kirst',
        sourceLicense: 'CC BY-SA 4.0',
        sourceUrl: 'https://apps.zum.de/apps/31417',
      }),
    ).toEqual({
      author: 'Karl Kirst',
      license: 'CC BY-SA 4.0',
      url: 'https://apps.zum.de/apps/31417',
      urlShowsAnswer: false,
    })
    expect(toExerciseCredit({})).toBeNull()
  })

  test.each([
    ['https://tatoeba.org/sentences/show/967155', true],
    ['https://tatoeba.org/en/sentences/show/967155', true],
    ['https://tatoeba.org/', false],
    ['https://coerll.utexas.edu/gg/gr/adj_02.html', false],
  ])('knows that a Tatoeba sentence page shows the whole sentence, so the answer: %s', (sourceUrl, shows) => {
    expect(toExerciseCredit({ sourceUrl })?.urlShowsAnswer).toBe(shows)
  })
})
