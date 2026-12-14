import type { Payload } from 'payload'

import type { PreparedBundle } from './bundle'
import { loadBundle, type LoadOptions, type LoadResult } from './load'
import { legacySeedWordSlugs, replaceSeedWords } from './replace-seed-words'
import { importWrite, type ImportWarning } from './update-rules'

/**
 * The one-off mapping from Vashabid's old seed grammar topics (German slugs)
 * to the Wörter topics on the same subject (spec #15, "Seed scenario
 * relink"), checked by eye against the topic titles. "Perfekt mit haben und
 * sein" is two topics in Wörter.
 */
export const seedGrammarTopicMapping: Readonly<Record<string, readonly string[]>> = {
  'bestimmter-artikel': ['articles'], // Bestimmter und unbestimmter Artikel
  'der-akkusativ': ['accusative'], // Der Akkusativ
  modalverben: ['modal-verbs'], // Modalverben im Präsens
  'perfekt-mit-haben-und-sein': ['perfekt-haben', 'perfekt-sein'], // Perfekt mit haben, Perfekt mit sein
  personalpronomen: ['personal-pronouns'], // Personalpronomen im Nominativ
  'praesens-regelmaessige-verben': ['present-regular'], // Präsens: regelmäßige Verben
  relativsaetze: ['relative-clauses'], // Relativsätze
  'trennbare-verben': ['separable-verbs'], // Trennbare Verben
}

const legacyTopicSlugs = Object.keys(seedGrammarTopicMapping)

interface StoredLink {
  id: number
  importKey?: null | string
  slug?: null | string
}

type Field = 'keyVocabulary' | 'relatedGrammarTopics'

/** A scenario's links in one of its versions. */
type Links = Record<Field, number[]>

/**
 * What the relink needs from before the load: the old seed documents the
 * scenarios link to (by id, with their slug) and, per scenario that links to
 * one, where those links sat in its published version and in its draft.
 * Deleting the old seed words drops their links, so this is read first.
 */
interface CapturedLinks {
  legacy: Record<Field, Map<number, string>>
  scenarios: { draft: Links | null; id: number; published: Links; title: string }[]
}

function ids(values: unknown): number[] {
  return ((values as unknown[] | null | undefined) ?? []).map((value) =>
    typeof value === 'object' && value !== null ? (value as { id: number }).id : (value as number),
  )
}

function linksOf(doc: Record<string, unknown>): Links {
  return { keyVocabulary: ids(doc.keyVocabulary), relatedGrammarTopics: ids(doc.relatedGrammarTopics) }
}

async function linkedLegacyDocs(
  payload: Payload,
  collection: 'grammar-topics' | 'words',
  linkIDs: number[],
  legacySlugs: readonly string[],
): Promise<Map<number, string>> {
  if (linkIDs.length === 0) return new Map()
  const result = await payload.find({
    collection,
    depth: 0,
    draft: true,
    overrideAccess: true,
    pagination: false,
    where: { id: { in: linkIDs } },
  })
  return new Map(
    (result.docs as unknown as StoredLink[]).flatMap((doc) =>
      !doc.importKey && doc.slug && legacySlugs.includes(doc.slug) ? [[doc.id, doc.slug] as const] : [],
    ),
  )
}

async function scenarioVersions(
  payload: Payload,
  id?: number,
): Promise<Map<number, { draft: Record<string, unknown> | null; published: Record<string, unknown> }>> {
  const read = (draft: boolean) =>
    payload.find({
      collection: 'scenarios',
      depth: 0,
      draft,
      overrideAccess: true,
      pagination: false,
      ...(id === undefined ? {} : { where: { id: { equals: id } } }),
    })
  const [published, latest] = await Promise.all([read(false), read(true)])
  const drafts = new Map(
    (latest.docs as unknown as Record<string, unknown>[])
      .filter((doc) => doc._status === 'draft')
      .map((doc) => [doc.id as number, doc]),
  )
  return new Map(
    (published.docs as unknown as Record<string, unknown>[]).map((doc) => [
      doc.id as number,
      { draft: drafts.get(doc.id as number) ?? null, published: doc },
    ]),
  )
}

async function captureScenarioLinks(payload: Payload): Promise<CapturedLinks> {
  const versions = [...(await scenarioVersions(payload)).entries()]
  const allLinks = versions.flatMap(([, { draft, published }]) => [
    linksOf(published),
    ...(draft ? [linksOf(draft)] : []),
  ])
  const legacy: CapturedLinks['legacy'] = {
    keyVocabulary: await linkedLegacyDocs(
      payload,
      'words',
      [...new Set(allLinks.flatMap((links) => links.keyVocabulary))],
      legacySeedWordSlugs,
    ),
    relatedGrammarTopics: await linkedLegacyDocs(
      payload,
      'grammar-topics',
      [...new Set(allLinks.flatMap((links) => links.relatedGrammarTopics))],
      legacyTopicSlugs,
    ),
  }
  const hasLegacy = (links: Links) =>
    links.keyVocabulary.some((id) => legacy.keyVocabulary.has(id)) ||
    links.relatedGrammarTopics.some((id) => legacy.relatedGrammarTopics.has(id))
  const scenarios = versions.flatMap(([id, { draft, published }]) => {
    const captured = { draft: draft ? linksOf(draft) : null, published: linksOf(published) }
    if (!hasLegacy(captured.published) && !(captured.draft && hasLegacy(captured.draft))) return []
    return [{ ...captured, id, title: String(published.title ?? published.slug ?? id) }]
  })
  return { legacy, scenarios }
}

function unique(values: number[]): number[] {
  return [...new Set(values)]
}

/**
 * The scenario's current links with every old seed link replaced: links to
 * old seed topics are still there (the topics are deleted after the relink);
 * links to old seed words are gone (deleting the words dropped them), so
 * their replacements go back where they were, in their captured order: after
 * the link that preceded them, or after the replacements restored just
 * before them. Every other link, an editor's added during the run included,
 * stays.
 */
function relinked(
  current: number[],
  captured: number[],
  legacy: Map<number, string>,
  replace: (slug: string) => number[],
  restoreDropped: boolean,
): number[] {
  const out = current.flatMap((id) => {
    const slug = legacy.get(id)
    return slug === undefined ? [id] : replace(slug)
  })
  if (restoreDropped) {
    // Where the next dropped link's replacements go: right after the last
    // captured link that is still there, or after the last ones restored.
    let insertAt = 0
    for (const id of captured) {
      const slug = legacy.get(id)
      if (slug === undefined || current.includes(id)) {
        const at = out.indexOf(id)
        if (at >= 0) insertAt = at + 1
        continue
      }
      const replacements = replace(slug)
      out.splice(insertAt, 0, ...replacements)
      insertAt += replacements.length
    }
  }
  return unique(out)
}

/**
 * Relinks each scenario that linked to old seed content: words to the
 * imported word with the same headword slug, grammar topics through the
 * mapping; a link that finds no match is dropped and listed. Decided on a
 * fresh copy read right before the write, so an edit made during the run
 * stays. A scenario with a pending draft keeps it a draft: the draft is
 * relinked as a draft, the published version through the database adapter
 * (the Local API would publish the draft).
 */
async function relinkScenarios(
  payload: Payload,
  bundle: PreparedBundle,
  importKeyIDs: LoadResult['importKeyIDs'],
  captured: CapturedLinks,
): Promise<ImportWarning[]> {
  const wordIDsBySlug = new Map(
    bundle.collections.words.flatMap((word) => {
      const id = importKeyIDs.words?.get(word.importKey)
      return id === undefined ? [] : [[word.slug, id] as const]
    }),
  )
  const topicIDs = importKeyIDs['grammar-topics'] ?? new Map<string, number>()
  const warnings: ImportWarning[] = []

  for (const scenario of captured.scenarios) {
    const warned = new Set<string>()
    const warn = (message: string) => {
      if (warned.has(message)) return
      warned.add(message)
      warnings.push({
        document: { relationTo: 'scenarios', value: scenario.id },
        kind: 'scenario-link',
        message,
        title: scenario.title,
      })
    }
    const replace: Record<Field, (slug: string) => number[]> = {
      keyVocabulary: (slug) => {
        const id = wordIDsBySlug.get(slug)
        if (id === undefined) warn(`Dropped the link to the word ${slug}: no imported word has this slug`)
        return id === undefined ? [] : [id]
      },
      relatedGrammarTopics: (slug) =>
        seedGrammarTopicMapping[slug].flatMap((topic) => {
          const id = topicIDs.get(topic)
          if (id === undefined) {
            warn(`Dropped the link to the grammar topic ${slug}: the Wörter topic ${topic} is not imported`)
          }
          return id === undefined ? [] : [id]
        }),
    }
    const changes = (current: Links, before: Links): Partial<Links> => {
      const next: Links = {
        keyVocabulary: relinked(current.keyVocabulary, before.keyVocabulary, captured.legacy.keyVocabulary, replace.keyVocabulary, true),
        relatedGrammarTopics: relinked(
          current.relatedGrammarTopics,
          before.relatedGrammarTopics,
          captured.legacy.relatedGrammarTopics,
          replace.relatedGrammarTopics,
          false,
        ),
      }
      return Object.fromEntries(
        (Object.keys(next) as Field[])
          .filter((field) => next[field].join() !== current[field].join())
          .map((field) => [field, next[field]]),
      )
    }

    const fresh = (await scenarioVersions(payload, scenario.id)).get(scenario.id)
    if (!fresh) continue
    const published = changes(linksOf(fresh.published), scenario.published)
    if (!fresh.draft) {
      if (Object.keys(published).length > 0) {
        await payload.update({ ...importWrite, collection: 'scenarios', data: published, depth: 0, draft: false, id: scenario.id })
      }
      continue
    }
    const draft = changes(linksOf(fresh.draft), scenario.draft ?? scenario.published)
    if (Object.keys(published).length > 0) {
      await payload.db.updateOne({ collection: 'scenarios', data: published, id: scenario.id, returning: false })
    }
    if (Object.keys(draft).length > 0) {
      await payload.update({ ...importWrite, collection: 'scenarios', data: draft, depth: 0, draft: true, id: scenario.id })
    }
  }
  return warnings
}

/** Deletes the old seed grammar topics: only these slugs, and only without an import key. */
async function replaceSeedGrammarTopics(payload: Payload): Promise<void> {
  await payload.delete({
    ...importWrite,
    collection: 'grammar-topics',
    depth: 0,
    where: {
      and: [{ slug: { in: legacyTopicSlugs } }, { importKey: { exists: false } }],
    },
  })
}

/**
 * The Wörter import over a database that may still hold Vashabid's old seed
 * content (spec #15, stories 23 and 25): the old seed words and grammar
 * topics are replaced, and the seed scenarios are relinked to the imported
 * words and topics, with every link that finds no match listed on the run.
 */
export async function loadReplacingSeedContent(
  payload: Payload,
  bundle: PreparedBundle,
  options: LoadOptions = {},
): Promise<LoadResult & { removedSeedWords: string[] }> {
  const captured = await captureScenarioLinks(payload)
  const removedSeedWords = await replaceSeedWords(payload)
  const result = await loadBundle(payload, bundle, {
    ...options,
    afterLoad: async (importKeyIDs) => {
      const warnings = await relinkScenarios(payload, bundle, importKeyIDs, captured)
      await replaceSeedGrammarTopics(payload)
      return warnings
    },
  })
  return { ...result, removedSeedWords }
}
