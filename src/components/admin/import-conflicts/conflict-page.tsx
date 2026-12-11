import type { Payload } from 'payload'

import { conflictView } from '@/lib/worter-import/conflict-view'
import { mayResolveConflicts } from './conflict-banner'
import { ConflictPanel } from './conflict-panel'

/**
 * A UI field on an import conflict's own page: the document it is on, what
 * Wörter would change and the conflict actions (while open), or how it was
 * resolved.
 */
export async function ImportConflictPage({ id, payload, user }: { id?: number | string; payload: Payload; user?: unknown }) {
  if (id === undefined || !mayResolveConflicts(user)) return null
  const view = await conflictView(payload, id)
  return view ? <ConflictPanel showDocument view={view} /> : null
}
