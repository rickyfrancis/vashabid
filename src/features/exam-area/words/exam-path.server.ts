import 'server-only'

import { hasFeature } from '@/features/account-features/features'
import type { Session } from '@/features/auth/types'
import type { WordId } from '@/features/learning/types'
import { PayloadExamProfiles } from '../profile-repository'
import { PayloadExamWords } from './repository'

/**
 * The list words the exam path takes new words from (#145), for the learner context: only for an account with the
 * exam feature that turned it on, and only once a list is imported. Otherwise nothing, and the batch path stays as it is.
 */
export async function examPathFor(session: Session): Promise<readonly WordId[] | undefined> {
  if (!hasFeature(session.user, 'exam')) return undefined
  if (!(await new PayloadExamProfiles(session.user).findExamPath())) return undefined
  const words = await new PayloadExamWords().findListWords()
  return words.length > 0 ? words.map(({ wordId }) => wordId) : undefined
}
