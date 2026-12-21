/**
 * The pages that export `unstable_dynamicStaleTime = 0` (#190), by address. `always-fresh.test.ts` holds it to the
 * pages' folders, so a page can't have one without the other.
 */
const FRESH = [
  'review',
  'batches/*/reading',
  'exam/lid/(cards|quiz/*|test/*)',
  'exam/mock(/*(/speaking(/*/record)?)?|/forms/*/marks)?',
  'exam/words/*',
  'exam/practise/(dictation|listening|reading|speaking)/*',
  // The study letters (#195) are plain pages the app may keep; `study` is not a task.
  'exam/practise/writing/(?!study(/|$))*',
  'exam/practise/(listening|reading)/attempt/*',
  'exam/practise/speaking/*/record',
]

const ADDRESS = new RegExp(`^(/(en|bn))?/(${FRESH.join('|').replaceAll('*', '[^/]+')})/?$`)

/** A page with an exercise, a clock or a hand-in: its screen holds its own place, which new data would upset. */
export const isAlwaysFresh = (pathname: string): boolean => ADDRESS.test(pathname)
