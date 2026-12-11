'use client'

/** "topic-tags" → "Topic tags". */
function label(collection: string): string {
  const words = collection.replace(/-/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

function relationID(value: unknown): null | number | string {
  if (typeof value === 'number' || typeof value === 'string') return value
  if (value !== null && typeof value === 'object') return relationID((value as { id?: unknown }).id)
  return null
}

/**
 * The import conflicts list's document column: a link to the conflicted
 * document in the admin (or to the global a conflict is on).
 */
export function ConflictDocumentCell({ cellData, rowData }: { cellData?: unknown; rowData?: Record<string, unknown> }) {
  const link = cellData as { relationTo?: string; value?: unknown } | null | undefined
  const id = relationID(link?.value)
  if (link?.relationTo && id !== null) {
    return <a href={`/admin/collections/${link.relationTo}/${id}`}>{`${label(link.relationTo)} ${id}`}</a>
  }
  const global = typeof rowData?.collection === 'string' ? rowData.collection : null
  return global ? <a href={`/admin/globals/${global}`}>{global}</a> : null
}
