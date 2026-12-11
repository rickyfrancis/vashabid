import { richTextToPlainText } from '../payload/fields/rich-text'
import { canonicalJson } from './fingerprint'

type Data = Record<string, unknown>

/** One field Wörter would change: where, what it is now and what Wörter brings. */
export interface ConflictChange {
  current: string
  incoming: string
  /** The field's readable path: "Meanings 3 › English terms". */
  path: string
}

const EMPTY = '—'

function isPlainObject(value: unknown): value is Data {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isRichText(value: unknown): boolean {
  return isPlainObject(value) && isPlainObject(value.root)
}

/** A list of rows (groups), compared row by row; a list of plain values is one value. */
function isRowList(value: unknown): value is unknown[] {
  return Array.isArray(value) && value.some((row) => isPlainObject(row) && !isRichText(row))
}

/** "definitionGerman" → "Definition German"; language names keep their capital. */
function label(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[-_]+/g, ' ')
    .toLowerCase()
    .replace(/\b(english|german|bangla)\b/g, (language) => language.charAt(0).toUpperCase() + language.slice(1))
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** A value as the conflict view shows it. */
function shown(value: unknown): string {
  if (value === undefined || value === null || value === '') return EMPTY
  if (typeof value === 'boolean') return value ? 'yes' : 'no'
  if (isRichText(value)) return richTextToPlainText(value).trim() || EMPTY
  if (Array.isArray(value)) return value.length === 0 ? EMPTY : value.map(shown).join(', ')
  if (isPlainObject(value)) return canonicalJson(value)
  return String(value)
}

function collect(current: unknown, incoming: unknown, path: string[], changes: ConflictChange[]): void {
  if (canonicalJson(current ?? null) === canonicalJson(incoming ?? null)) return
  const bothGroups =
    (isPlainObject(current) || current == null) &&
    (isPlainObject(incoming) || incoming == null) &&
    !isRichText(current) &&
    !isRichText(incoming)
  if (bothGroups && (isPlainObject(current) || isPlainObject(incoming))) {
    const a = (current ?? {}) as Data
    const b = (incoming ?? {}) as Data
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])]
    for (const key of keys) collect(a[key], b[key], [...path, label(key)], changes)
    return
  }
  if ((isRowList(current) || isRowList(incoming)) && (Array.isArray(current) || current == null) && (Array.isArray(incoming) || incoming == null)) {
    const a = (current ?? []) as unknown[]
    const b = (incoming ?? []) as unknown[]
    const last = path.length - 1
    for (let index = 0; index < Math.max(a.length, b.length); index++) {
      const rowPath = [...path.slice(0, last), `${path[last]} ${index + 1}`]
      collect(a[index], b[index], rowPath, changes)
    }
    return
  }
  changes.push({ current: shown(current), incoming: shown(incoming), path: path.join(' › ') })
}

/**
 * What Wörter would change on a conflicted document: its imported fields
 * now against the incoming values (both as the collection's
 * `importedValues` read them), field by field. Groups and list rows are
 * followed down to the changed field; a list of plain values, rich text and
 * a plain value are shown whole.
 */
export function conflictChanges(current: Data, incoming: Data): ConflictChange[] {
  const changes: ConflictChange[] = []
  const keys = [...new Set([...Object.keys(current), ...Object.keys(incoming)])]
  for (const key of keys) collect(current[key], incoming[key], [label(key)], changes)
  return changes
}
