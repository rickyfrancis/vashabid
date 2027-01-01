import { randomBytes } from 'node:crypto'

import type { CollectionBeforeChangeHook, Field, Tab } from 'payload'

import {
  wordUsageLabelNames,
  wordUsageLabels,
} from '../../src/features/words/constants'

/**
 * A word's meanings, its synonyms and antonyms (each pointing at the meaning
 * it belongs to, or at none for the word as a whole) and its top synonyms:
 * the meaning fields the Wörter import writes (#22). Synonyms are a list of
 * their own rather than nested in the meanings: Payload cannot store a
 * many-valued select two arrays deep with versions on.
 */

const usageLabelsField = (description: string): Field => ({
  name: 'usageLabels',
  type: 'select',
  admin: { description },
  hasMany: true,
  label: 'Usage labels',
  options: wordUsageLabels.map((usageLabel) => ({
    label: wordUsageLabelNames[usageLabel],
    value: usageLabel,
  })),
})

const kindField: Field = {
  name: 'kind',
  type: 'select',
  admin: { width: '30%' },
  defaultValue: 'synonym',
  label: 'Kind',
  options: [
    { label: 'Synonym', value: 'synonym' },
    { label: 'Antonym', value: 'antonym' },
  ],
  required: true,
}

const termField: Field = {
  name: 'term',
  type: 'text',
  admin: { width: '70%' },
  label: 'Term',
  required: true,
}

const linkedWordField: Field = {
  name: 'linkedWord',
  type: 'text',
  admin: {
    description:
      'The import key (lemma|part of speech, e.g. tun|verb) of the list word this term is. The word page links to it while that word is published; otherwise it shows the plain term.',
  },
  label: 'List word',
}

const flaggedField: Field = {
  name: 'flagged',
  type: 'checkbox',
  admin: {
    description: 'Wörter flags terms whose use is marked (formal, outdated, regional…).',
  },
  defaultValue: false,
  label: 'Flagged',
}

const synonymFields: Field[] = [
  { type: 'row', fields: [kindField, termField] },
  {
    name: 'meaningId',
    type: 'text',
    admin: {
      description:
        "The meaning id (on the Meanings tab) of the meaning this term belongs to. Empty for a synonym of the word as a whole.",
    },
    index: true,
    label: 'Meaning id',
  },
  usageLabelsField('Labels that warn how the term is used.'),
  flaggedField,
  linkedWordField,
]

const meaningFields: Field[] = [
  {
    name: 'meaningId',
    type: 'text',
    admin: {
      description:
        'Fixed internal id that examples and synonyms point at. It stays the same when the meaning is reordered or rewritten.',
      readOnly: true,
    },
    index: true,
    label: 'Meaning id',
  },
  {
    type: 'row',
    fields: [
      {
        name: 'homograph',
        type: 'number',
        admin: {
          description: 'Which of several words spelt alike this meaning belongs to.',
          width: '30%',
        },
        label: 'Homograph',
      },
      {
        name: 'qualifier',
        type: 'text',
        admin: {
          description: 'Narrows the meaning (of a person, das Stift).',
          width: '70%',
        },
        label: 'Qualifier',
      },
    ],
  },
  {
    name: 'definitionGerman',
    type: 'textarea',
    label: 'German definition',
  },
  {
    name: 'englishTerms',
    type: 'array',
    admin: { description: 'English terms for this meaning, most common first.' },
    fields: [{ name: 'term', type: 'text', required: true }],
    label: 'English terms',
  },
  {
    name: 'englishGloss',
    type: 'textarea',
    admin: { description: 'A short English explanation of the meaning.' },
    label: 'English gloss',
  },
  usageLabelsField('Labels that warn how the word is used in this meaning (vulgar, colloquial…).'),
  {
    name: 'topicTags',
    type: 'relationship',
    admin: {
      description:
        "The topics of this meaning alone. They don't count as the word's topics, which are on the Relationships tab.",
    },
    hasMany: true,
    label: 'Topic tags',
    maxDepth: 1,
    relationTo: 'topic-tags',
  },
]

/** The admin tab with the meaning fields, imported by `collections/Words.ts`. */
export const meaningsTab: Tab = {
  label: 'Meanings',
  admin: {
    description:
      "The word's meanings in Wörter's order, then its synonyms and antonyms. Reordering or rewriting a meaning keeps its meaning id, which the synonyms point at.",
  },
  fields: [
    {
      name: 'meanings',
      type: 'array',
      fields: meaningFields,
      label: 'Meanings',
    },
    {
      name: 'synonyms',
      type: 'array',
      admin: {
        description:
          'Synonyms and antonyms of one meaning (by its meaning id) or of the word as a whole, in Wörter\'s order.',
      },
      fields: synonymFields,
      label: 'Synonyms and antonyms',
    },
    {
      name: 'topSynonyms',
      type: 'array',
      admin: { description: "The word's top synonyms and antonyms, shown first." },
      fields: [
        { type: 'row', fields: [kindField, termField] },
        usageLabelsField('Labels that warn how the term is used.'),
        linkedWordField,
      ],
      label: 'Top synonyms and antonyms',
    },
  ],
}

type Row = Record<string, unknown>

function newMeaningID(taken: Set<string>): string {
  for (;;) {
    const id = randomBytes(8).toString('hex')
    if (!taken.has(id)) return id
  }
}

/**
 * Keeps every meaning's id fixed. A meaning the save keeps (by its row id)
 * gets back the id it had, whatever the save sent, so a reorder or a rewrite
 * never changes it; those ids are reserved first, so a copy of a meaning
 * (Payload's "Duplicate" copies the id under a new row id) never takes its
 * original's id, wherever it sits. Any other row keeps the id it brings (the
 * import's) unless that id is taken, and otherwise gets a new one (a meaning
 * added in the admin, or by a word written in Vashabid).
 */
export const keepMeaningIDs: CollectionBeforeChangeHook = ({ data, originalDoc }) => {
  if (!Array.isArray(data.meanings)) return data
  const owned = new Map<string, string>()
  for (const row of (originalDoc?.meanings ?? []) as Row[]) {
    if (typeof row.id === 'string' && typeof row.meaningId === 'string' && row.meaningId) {
      owned.set(row.id, row.meaningId)
    }
  }
  const rows = data.meanings as Row[]
  const ownedID = (row: Row) => (typeof row.id === 'string' ? owned.get(row.id) : undefined)
  const taken = new Set(rows.map(ownedID).filter((id): id is string => id !== undefined))

  return {
    ...data,
    meanings: rows.map((row) => {
      const own = ownedID(row)
      if (own) return { ...row, meaningId: own }
      const brought = typeof row.meaningId === 'string' ? row.meaningId : ''
      const meaningId = brought && !taken.has(brought) ? brought : newMeaningID(taken)
      taken.add(meaningId)
      return { ...row, meaningId }
    }),
  }
}
