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

/** A scenario link as it was before the import: kept as it is, or to an old seed document. */
type CapturedLink = { id: number } | { legacySlug: string }

interface CapturedScenario {
  id: number
  keyVocabulary: CapturedLink[]
  relatedGrammarTopics: CapturedLink[]
  title: string
}

interface StoredLink {
  id: number
  importKey?: null | string
  slug?: null | string
}

function ids(values: unknown): number[] {
  return ((values as unknown[] | null | undefined) ?? []).map((value) =>
    typeof value === 'object' && value !== null ? (value as { id: number }).id : (value as number),
  )
}

async function linkedDocs(
  payload: Payload,
  collection: 'grammar-topics' | 'words',
  linkIDs: number[],
): Promise<Map<number, StoredLink>> {
  if (linkIDs.length === 0) return new Map()
  const result = await payload.find({
    collection,
    depth: 0,
    draft: true,
    overrideAccess: true,
    pagination: false,
    where: { id: { in: linkIDs } },
  })
  return new Map((result.docs as unknown as StoredLink[]).map((doc) => [doc.id, doc]))
}

function capture(
  linkIDs: number[],
  docs: Map<number, StoredLink>,
  legacySlugs: readonly string[],
): CapturedLink[] {
  return linkIDs.map((id) => {
    const doc = docs.get(id)
    return doc && !doc.importKey && doc.slug && legacySlugs.includes(doc.slug)
      ? { legacySlug: doc.slug }
      : { id }
  })
}

/**
 * Every scenario's links, with those to the old seed words and topics by
 * slug: read before the old seed words are deleted, which drops their links.
 */
async function captureScenarioLinks(payload: Payload): Promise<CapturedScenario[]> {
  const result = await payload.find({
    collection: 'scenarios',
    depth: 0,
    draft: true,
    overrideAccess: true,
    pagination: false,
  })
  const scenarios = result.docs as unknown as Record<string, unknown>[]
  const words = await linkedDocs(payload, 'words', [...new Set(scenarios.flatMap((s) => ids(s.keyVocabulary)))])
  const topics = await linkedDocs(payload, 'grammar-topics', [
    ...new Set(scenarios.flatMap((s) => ids(s.relatedGrammarTopics))),
  ])
  return scenarios.map((scenario) => ({
    id: scenario.id as number,
    keyVocabulary: capture(ids(scenario.keyVocabulary), words, legacySeedWordSlugs),
    relatedGrammarTopics: capture(ids(scenario.relatedGrammarTopics), topics, legacyTopicSlugs),
    title: String(scenario.title ?? scenario.slug ?? scenario.id),
  }))
}

function unique(values: number[]): number[] {
  return [...new Set(values)]
}

/**
 * Relinks each scenario's links to old seed content: words to the imported
 * word with the same headword slug, grammar topics through the mapping. A
 * link that finds no match is dropped and listed. A scenario whose links
 * don't change is not written.
 */
async function relinkScenarios(
  payload: Payload,
  bundle: PreparedBundle,
  importKeyIDs: LoadResult['importKeyIDs'],
  captured: CapturedScenario[],
): Promise<ImportWarning[]> {
  const wordIDsBySlug = new Map(
    bundle.collections.words.flatMap((word) => {
      const id = importKeyIDs.words?.get(word.importKey)
      return id === undefined ? [] : [[word.slug, id] as const]
    }),
  )
  const topicIDs = importKeyIDs['grammar-topics'] ?? new Map<string, number>()
  const warnings: ImportWarning[] = []

  for (const scenario of captured) {
    const warn = (message: string) =>
      warnings.push({
        document: { relationTo: 'scenarios', value: scenario.id },
        kind: 'scenario-link',
        message,
        title: scenario.title,
      })
    const keyVocabulary = unique(
      scenario.keyVocabulary.flatMap((link) => {
        if ('id' in link) return [link.id]
        const id = wordIDsBySlug.get(link.legacySlug)
        if (id === undefined) {
          warn(`Dropped the link to the word ${link.legacySlug}: no imported word has this slug`)
          return []
        }
        return [id]
      }),
    )
    const relatedGrammarTopics = unique(
      scenario.relatedGrammarTopics.flatMap((link) => {
        if ('id' in link) return [link.id]
        return seedGrammarTopicMapping[link.legacySlug].flatMap((topic) => {
          const id = topicIDs.get(topic)
          if (id === undefined) {
            warn(`Dropped the link to the grammar topic ${link.legacySlug}: the Wörter topic ${topic} is not imported`)
            return []
          }
          return [id]
        })
      }),
    )

    const current = await payload.find({
      collection: 'scenarios',
      depth: 0,
      draft: true,
      limit: 1,
      overrideAccess: true,
      where: { id: { equals: scenario.id } },
    })
    const doc = current.docs[0] as unknown as Record<string, unknown> | undefined
    if (!doc) continue
    const unchanged =
      ids(doc.keyVocabulary).join() === keyVocabulary.join() &&
      ids(doc.relatedGrammarTopics).join() === relatedGrammarTopics.join()
    if (unchanged) continue
    await payload.update({
      ...importWrite,
      collection: 'scenarios',
      data: { keyVocabulary, relatedGrammarTopics },
      depth: 0,
      // An editor's unpublished draft stays a draft.
      draft: doc._status === 'draft',
      id: scenario.id,
    })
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
