import 'server-only'

import { cache } from 'react'

import { getSession } from '@/features/auth/session.server'
import { mayRecordVoiceSamples } from './access'
import { voiceSampleService } from './create-service'
import type { Visitor } from './audio-route'

export { voiceSampleService }

/** Who makes this request, as the voice samples see them; null for a visitor. */
export async function getVisitor(): Promise<null | Visitor> {
  const session = await getSession()
  if (!session) return null
  const { user } = session
  return { admin: user.role === 'admin', id: Number(user.id), mayRecord: mayRecordVoiceSamples(user) }
}

/**
 * The page of this account: to record with the exam feature; without it, only to delete what was sent before an admin
 * switched the feature off. Null when there is none. Asked once for a request, by the page and by its folder's layout,
 * which asks before the loading state begins so that nobody else gets more than a 404 (#166).
 */
export const voiceSamplesPageOf = cache(async () => {
  const visitor = await getVisitor()
  if (!visitor) return null
  const samples = await voiceSampleService().list(visitor.id)
  return visitor.mayRecord || samples.length > 0 ? { mayRecord: visitor.mayRecord, samples } : null
})
