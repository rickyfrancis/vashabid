'use client'

const marks: Record<string, { className: string; label: string }> = {
  edited: { className: 'import-mark', label: 'Edited' },
  openImportConflict: { className: 'import-mark import-mark--conflict', label: 'Import conflict' },
}

/**
 * The open import conflict and edited flags in a list: a mark where set,
 * nothing otherwise, so a conflicted document stands out among thousands.
 */
export function ImportMarkCell({ cellData, field }: { cellData?: unknown; field?: { name?: string } }) {
  const mark = marks[field?.name ?? '']
  if (cellData !== true || !mark) return null
  return <span className={mark.className}>{mark.label}</span>
}
