import 'server-only'

import type { Payload } from 'payload'

import { hasFeature } from '@/features/account-features/features'
import type { Session } from '@/features/auth/types'
import type { WordId } from '@/features/learning/types'
import { listWordIdsCache } from '@/lib/exam-word-list/list-word-ids-cache'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { PayloadExamProfiles } from '../profile-repository'
import { PayloadExamWords } from './repository'

/**
 * The list words the exam path takes new words from (#145), for the learner context: only for an account with the
 * exam feature that turned it on, and only once a list is imported. Otherwise nothing, and the batch path stays as it is.
 * Every review action asks: the setting is read each time, the list word ids are kept for a minute (one light query).
 */
export async function examPathFor(
  session: Session,
  payload: () => Promise<Payload> = getPayloadClient,
): Promise<readonly WordId[] | undefined> {
  if (!hasFeature(session.user, 'exam')) return undefined
  if (!(await new PayloadExamProfiles(session.user, payload).findExamPath())) return undefined
  const ids = await listWordIdsCache().get(() => new PayloadExamWords(payload).findListWordIds())
  return ids.length > 0 ? ids : undefined
}
