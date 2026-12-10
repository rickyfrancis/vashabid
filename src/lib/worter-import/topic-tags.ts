import { DatabaseSync } from 'node:sqlite'

import type { Payload } from 'payload'

import { isEdited, type ImportedCollection } from './imported-collection'
import { headwordSlug } from './prepare'
import {
  importWrite,
  loadImportedCollection,
  type CollectionLoadResult,
  type LoadCollectionOptions,
} from './update-rules'

/**
 * One of Wörter's topics as the Wörter import writes it into Topic Tags
 * (#25). Wörter's topics merge with the existing tags by German name (see
 * `adoptTopicTags`); an unmatched one becomes a new tag.
 */
export interface PreparedTopicTag {
  /** What the topic covers, in English (Wörter's `about`; its English name where it has none). */
  englishDescription: string
  englishName: string
  /** Wörter's topic id: the tag's identity across Wörter imports. */
  importKey: string
  /** The German name. */
  name: string
  /** The public URL slug of a new tag, from the German name; locked once assigned. */
  slug: string
  /** Wörter's order. */
  sortOrder: number
}

interface TopicRow {
  about: null | string
  id: string
  name: string
  name_de: string
  sort: number
}

function cleanText(value: null | string): null | string {
  const trimmed = value?.trim() ?? ''
  return trimmed.length > 0 ? trimmed : null
}

/**
 * prepare: Wörter's `topics` → topic tags, in Wörter's order. The counts of
 * words per topic are left out (measured on Wörter's side, not shown). Opens
 * the database read-only.
 */
export function readTopicTags(databasePath: string): PreparedTopicTag[] {
  const database = new DatabaseSync(databasePath, { readOnly: true })
  try {
    const rows = database
      .prepare('SELECT id, sort, name, name_de, about FROM topics ORDER BY sort, id')
      .all() as unknown as TopicRow[]
    return rows.map((row) => {
      const englishName = row.name.trim()
      return {
        englishDescription: cleanText(row.about) ?? englishName,
        englishName,
        importKey: row.id,
        name: row.name_de.trim(),
        slug: headwordSlug(row.name_de),
        sortOrder: row.sort,
      }
    })
  } finally {
    database.close()
  }
}

type Data = Record<string, unknown>

/** A tag's imported fields, as the import writes them (create and update). */
function importedTagFields(tag: PreparedTopicTag) {
  return {
    english: { description: tag.englishDescription, name: tag.englishName },
    name: tag.name,
    sortOrder: tag.sortOrder,
  }
}

/**
 * Topic tags take part in re-imports by Wörter's topic id. Bangla, the
 * parent tag and the slug are Vashabid's: never imported.
 */
export const importedTopicTags: ImportedCollection<PreparedTopicTag> = {
  collection: 'topic-tags',
  // Published as reviewed (ADR 0005).
  createData: (tag) => ({
    ...importedTagFields(tag),
    _status: 'published',
    generateSlug: false,
    importKey: tag.importKey,
    lifecycleStatus: 'active',
    review: { banglaReviewed: false, englishReviewed: true, germanReviewed: true },
    // Locked once assigned: an update never rewrites it.
    slug: tag.slug,
  }),
  importedValues: (source: Data) => {
    const english = (source.english as Data | null | undefined) ?? {}
    return {
      englishDescription: english.description ?? null,
      englishName: english.name ?? null,
      name: source.name ?? null,
      sortOrder: source.sortOrder ?? null,
    }
  },
  title: (doc) => String(doc.name ?? ''),
  updateData: importedTagFields,
}

/** A tag's German name as the merge compares it: case, spacing and "&" = "und" don't count. */
export function topicNameKey(name: unknown): string {
  return String(name ?? '')
    .toLocaleLowerCase('de-DE')
    .replace(/&/g, ' und ')
    .replace(/\s+/g, ' ')
    .trim()
}

interface StoredTag extends Data {
  _status?: null | string
  id: number
  importKey?: null | string
  name?: null | string
  slug?: null | string
}

/**
 * The merge by name: a topic no tag holds by its import key adopts the
 * existing tag of the same German name that has none (a tag written in
 * Vashabid), so tags are never duplicated. The adopted tag keeps everything
 * an editor wrote and takes Wörter's topic id as its import key, without a
 * fingerprint: the update rules treat it as an edited document, so Wörter's
 * differing values become an import conflict (ADR 0001), and one already
 * holding Wörter's values is adopted unedited. Tags without a match stay as
 * they are.
 */
async function adoptTopicTags(payload: Payload, rows: readonly PreparedTopicTag[]): Promise<StoredTag[]> {
  const { docs } = await payload.find({
    collection: 'topic-tags',
    depth: 0,
    draft: true,
    overrideAccess: true,
    pagination: false,
  })
  const tags = docs as unknown as StoredTag[]
  const keyed = new Set(tags.map((tag) => tag.importKey).filter(Boolean))
  const unkeyed = tags.filter((tag) => !tag.importKey)

  for (const row of rows) {
    if (keyed.has(row.importKey)) continue
    const match = unkeyed.find((tag) => topicNameKey(tag.name) === topicNameKey(row.name))
    if (!match) continue
    unkeyed.splice(unkeyed.indexOf(match), 1)
    match.importKey = row.importKey
    await payload.update({
      ...importWrite,
      collection: 'topic-tags',
      data: { edited: isEdited(importedTopicTags, { ...match, importKey: row.importKey }), importKey: row.importKey },
      depth: 0,
      // An editor's unpublished draft stays a draft.
      draft: match._status === 'draft',
      id: match.id,
    })
  }
  return tags
}

/**
 * The bundle's topics with slugs free among the stored tags (every tag's
 * latest version, an editor's unpublished draft and an archived tag
 * included): a topic no tag holds yet keeps the slug prepare gave it unless
 * a stored tag or an earlier new topic has it; then it gets the first free
 * `-n`, as phrases do. A stored tag's slug never changes: the import doesn't
 * write slugs on update.
 */
export function withFreeTagSlugs(
  rows: readonly PreparedTopicTag[],
  stored: readonly Pick<StoredTag, 'importKey' | 'slug'>[],
): PreparedTopicTag[] {
  const storedKeys = new Set(stored.flatMap((tag) => (tag.importKey ? [tag.importKey] : [])))
  const taken = new Set(stored.flatMap((tag) => (tag.slug ? [tag.slug] : [])))
  return rows.map((row) => {
    if (storedKeys.has(row.importKey)) return row
    let slug = row.slug
    for (let n = 2; taken.has(slug); n++) slug = `${row.slug}-${n}`
    taken.add(slug)
    return slug === row.slug ? row : { ...row, slug }
  })
}

/** Loads Wörter's topics into the topic tags: the merge by name, free slugs for new tags, then every re-import rule. */
export async function loadTopicTags(
  payload: Payload,
  rows: readonly PreparedTopicTag[],
  context: LoadCollectionOptions,
): Promise<CollectionLoadResult> {
  const stored = await adoptTopicTags(payload, rows)
  return loadImportedCollection(payload, importedTopicTags, withFreeTagSlugs(rows, stored), context)
}
