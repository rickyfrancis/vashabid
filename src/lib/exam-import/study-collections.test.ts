// @vitest-environment node
import { expect, test } from 'vitest'

import { ExamStudyLetters } from '../../../collections/ExamStudyLetters'

test('the admin says plainly that a study letter written there is not shown to learners (#193)', () => {
  expect(ExamStudyLetters.admin?.description).toContain(
    'Letters written here are not shown to learners; study letters come from the bundle.',
  )
})
