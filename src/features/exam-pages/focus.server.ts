import 'server-only'

import { getPayloadClient } from '@/lib/payload/getPayload'

/** Whether signing in leads this account to the exam pages: yes, until they switch it off. */
export async function findExamFocus(learner: number | string, payload = getPayloadClient): Promise<boolean> {
  const { docs } = await (await payload()).find({
    collection: 'exam-profiles',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    select: { focus: true },
    where: { learner: { equals: learner } },
  })
  return docs[0]?.focus !== false
}
