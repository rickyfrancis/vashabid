import type { Payload } from 'payload'

import { getActivePayloadUser } from '@/lib/payload/access/values'
import { openConflictOfDocument, openConflictOfGlobal } from '@/lib/worter-import/conflict-view'
import { isConflictedGlobal } from '@/lib/worter-import/imported-rules'
import { importedCollections, type ImportedCollectionSlug } from '@/lib/worter-import/imported-slugs'
import { ConflictPanel } from './conflict-panel'

interface BannerProps {
  collectionSlug?: string
  /** Set for an imported global (the field's `serverProps`). */
  global?: string
  id?: number | string
  payload: Payload
  user?: unknown
}

/** Whether someone may resolve import conflicts: an active editor or admin. */
export function mayResolveConflicts(user: unknown): boolean {
  const active = getActivePayloadUser(user)
  return active?.role === 'admin' || active?.role === 'editor'
}

function isImportedCollection(slug: string | undefined): slug is ImportedCollectionSlug {
  return (importedCollections as readonly string[]).includes(slug ?? '')
}

/**
 * A UI field above an imported document's fields (and an imported
 * global's): its open import conflict, with what Wörter would change and the
 * conflict actions. Nothing when there is none.
 */
export async function ImportConflictBanner({ collectionSlug, global, id, payload, user }: BannerProps) {
  if (!mayResolveConflicts(user)) return null
  const view =
    global && isConflictedGlobal(global)
      ? await openConflictOfGlobal(payload, global)
      : id !== undefined && isImportedCollection(collectionSlug)
        ? await openConflictOfDocument(payload, collectionSlug, id)
        : null
  return view ? <ConflictPanel view={view} /> : null
}
