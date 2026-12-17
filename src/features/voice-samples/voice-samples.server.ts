import 'server-only'

import { getSession } from '@/features/auth/session.server'
import { mayRecordVoiceSamples } from './access'
import type { Visitor } from './audio-route'

export { voiceSampleService } from './create-service'

/** Who makes this request, as the voice samples see them; null for a visitor. */
export async function getVisitor(): Promise<null | Visitor> {
  const session = await getSession()
  if (!session) return null
  const { user } = session
  return { admin: user.role === 'admin', id: Number(user.id), mayRecord: mayRecordVoiceSamples(user) }
}
