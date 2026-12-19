import 'server-only'

import { getPayloadClient } from '@/lib/payload/getPayload'

/** Whether an account has answered the onboarding's questions. */
export async function isOnboarded(userId: number | string, payload = getPayloadClient): Promise<boolean> {
  const { docs } = await (await payload()).find({
    collection: 'learner-profiles',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    select: { onboardingCompletedAt: true },
    where: { user: { equals: userId } },
  })
  return Boolean(docs[0]?.onboardingCompletedAt)
}
