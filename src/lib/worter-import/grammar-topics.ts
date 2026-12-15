import type { Payload } from 'payload'

import type { CefrLevel } from '@/lib/content/cefr'
import type { RichTextValue } from '@/lib/payload/fields/rich-text'
import type { ImportedCollection } from './imported-collection'
import { explanationCreditData, explanationCreditValues, type PreparedExplanationCredit } from './source-credits'
import {
  loadImportedCollection,
  type CollectionLoadResult,
  type ImportWarning,
  type LoadCollectionOptions,
} from './update-rules'

/** An outside link of a grammar topic (Wörter's source name left out). */
export interface GrammarTopicLink {
  title: string
  url: string
}

/** A grammar topic as the Wörter import writes it. */
export interface PreparedGrammarTopic {
  category: null | string
  cefrLevel: CefrLevel
  /**
   * Explanations that did not convert cleanly from Markdown to rich text,
   * listed on the import run (not an imported field).
   */
  conversionWarnings: string[]
  englishTitle: string
  /**
   * Each explanation's credit, in the explanations' order; null for one of
   * Wörter's own (#97). Absent in bundles prepared before.
   */
  explanationCredits?: (null | PreparedExplanationCredit)[]
  /** Wörter's explanations, Markdown converted to rich text, in their order. */
  explanations: RichTextValue[]
  /** The first batch whose words cover the topic's sentences: a measured figure. */
  firstBatch: null | number
  /** Wörter's topic id: the topic's identity across Wörter imports. */
  importKey: string
  links: GrammarTopicLink[]
  /** The German title. */
  name: string
  /** Position in Wörter's learning order. */
  order: number
  /** Import keys of the topics this one builds on. */
  prerequisites: string[]
  /** The name of the rule Wörter labels sentences with this topic by. */
  rule: null | string
  /** Share of Wörter's sentences that use the topic, in percent: a measured figure. */
  sentenceShare: null | number
  /** Wörter's topic id, locked once assigned. */
  slug: string
  summary: null | string
}

type Data = Record<string, unknown>

function relationshipID(value: unknown): unknown {
  return value !== null && typeof value === 'object' ? (value as { id?: unknown }).id : value
}

function explanationRows(source: Data): Data[] {
  return (source.english as { explanations?: Data[] | null } | null)?.explanations ?? []
}

function linksOf(source: Data): GrammarTopicLink[] {
  return ((source.links as { title?: unknown; url?: unknown }[] | null) ?? []).map((link) => ({
    title: String(link.title ?? ''),
    url: String(link.url ?? ''),
  }))
}

/**
 * Grammar topics take part in re-imports by Wörter's topic id. Prerequisites
 * are relationships: they are written (and fingerprinted) as the stored ids
 * of the topics they point at, which `topicIDs` resolves. The load fills it
 * as it goes; prepare puts every topic after its prerequisites.
 */
export function importedGrammarTopics(
  topicIDs: ReadonlyMap<string, number>,
): ImportedCollection<PreparedGrammarTopic> {
  const resolve = (topic: PreparedGrammarTopic, key: string): number => {
    const id = topicIDs.get(key)
    if (id === undefined) {
      throw new Error(`Grammar topic ${topic.importKey} needs ${key}, which is not loaded`)
    }
    return id
  }

  /** A topic's imported fields, as the import writes them (create and update). */
  const importedFields = (topic: PreparedGrammarTopic) => ({
    category: topic.category,
    cefrLevel: topic.cefrLevel,
    english: {
      explanations: topic.explanations.map((explanation, index) => ({
        explanation,
        ...explanationCreditData(topic.explanationCredits?.[index]),
      })),
    },
    englishTitle: topic.englishTitle,
    firstBatch: topic.firstBatch,
    links: topic.links.map((link) => ({ ...link })),
    name: topic.name,
    order: topic.order,
    prerequisites: topic.prerequisites.map((key) => resolve(topic, key)),
    rule: topic.rule,
    sentenceShare: topic.sentenceShare,
    summary: topic.summary,
  })

  return {
    collection: 'grammar-topics',
    createData: (topic) => ({
      ...importedFields(topic),
      _status: 'published',
      generateSlug: false,
      importKey: topic.importKey,
      lifecycleStatus: 'active',
      review: { banglaReviewed: false, englishReviewed: true, germanReviewed: true },
      // Locked once assigned: an update never rewrites it.
      slug: topic.slug,
    }),
    // Stored fingerprints from before #61 cover the topic's fields as of #30.
    fieldsBeforeRecording: [
      [
        'category',
        'cefrLevel',
        'englishTitle',
        'explanations',
        'firstBatch',
        'links',
        'name',
        'order',
        'prerequisites',
        'rule',
        'sentenceShare',
        'summary',
      ],
    ],
    importedValues: (source) => ({
      category: source.category ?? null,
      cefrLevel: source.cefrLevel ?? null,
      englishTitle: source.englishTitle ?? null,
      explanations: explanationRows(source).map((row) => row.explanation ?? null),
      ...explanationCreditValues(explanationRows(source)),
      firstBatch: source.firstBatch ?? null,
      links: linksOf(source),
      name: source.name ?? null,
      order: source.order ?? null,
      prerequisites: ((source.prerequisites as unknown[] | null) ?? []).map(relationshipID),
      rule: source.rule ?? null,
      sentenceShare: source.sentenceShare ?? null,
      summary: source.summary ?? null,
    }),
    title: (doc) => String(doc.englishTitle ?? doc.name ?? ''),
    updateData: importedFields,
  }
}

/**
 * Loads the grammar topics with every re-import rule, linking each topic's
 * prerequisites to the topics loaded before it, and lists the explanations
 * that did not convert cleanly.
 */
export async function loadGrammarTopics(
  payload: Payload,
  rows: readonly PreparedGrammarTopic[],
  { archiveMissing, importKeyIDs, worterVersion }: Omit<LoadCollectionOptions, 'ids'>,
): Promise<CollectionLoadResult> {
  const ids = new Map<string, number>()
  const rules = importedGrammarTopics(ids)
  const result = await loadImportedCollection(payload, rules, rows, {
    archiveMissing,
    ids,
    importKeyIDs,
    worterVersion,
  })
  const warnings: ImportWarning[] = rows.flatMap((row) =>
    row.conversionWarnings.map((message) => ({
      document: { relationTo: 'grammar-topics' as const, value: result.ids.get(row.importKey) as number },
      kind: 'explanation' as const,
      message,
      title: row.englishTitle,
    })),
  )
  return { ...result, warnings }
}
