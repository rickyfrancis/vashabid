import { examPath } from '@/features/exams/paths'

const [dtz, lid] = [examPath('dtz-b1').slice(1), examPath('lid').slice(1)]

/**
 * The pages that export `unstable_dynamicStaleTime = 0` (#190), by address. `always-fresh.test.ts` holds it to the
 * pages' folders, so a page can't have one without the other.
 */
const FRESH = [
  'review',
  'batches/*/reading',
  `${lid}/(cards|quiz/*|test/*)`,
  `${dtz}/mock(/*(/speaking(/*/record)?)?|/forms/*/marks)?`,
  `${dtz}/words/*`,
  `${dtz}/practise/(dictation|listening|reading|speaking|writing)/*`,
  `${dtz}/practise/(listening|reading)/attempt/*`,
  `${dtz}/practise/sheets(/*)?`,
  `${dtz}/practise/speaking/*/record`,
]

const ADDRESS = new RegExp(`^(/(en|bn))?/(${FRESH.join('|').replaceAll('*', '[^/]+')})/?$`)

/** A page with an exercise, a clock or a hand-in: its screen holds its own place, which new data would upset. */
export const isAlwaysFresh = (pathname: string): boolean => ADDRESS.test(pathname)
