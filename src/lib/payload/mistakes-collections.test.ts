import type { CollectionConfig, Field, PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { GrammarMistakes } from '../../../collections/GrammarMistakes'
import { LearnerErrors } from '../../../collections/LearnerErrors'
import { FalseFriends } from '../../../collections/FalseFriends'
import { enforceEditorDrafts } from '../../../collections/hooks/content'
import { importedGrammarMistakes } from '../worter-import/grammar-mistakes'
import { importedLearnerErrors } from '../worter-import/learner-errors'
import { importedFalseFriends } from '../worter-import/false-friends'
import { importFingerprintOf, type ImportedCollection } from '../worter-import/imported-collection'

type Row = Record<string, unknown>

function fieldsOf(fields: Field[], prefix = ''): (Field & { path: string })[] {
  return fields.flatMap((field) => {
    if (field.type === 'tabs') return fieldsOf(field.tabs.flatMap((tab) => tab.fields), prefix)
    if (field.type === 'collapsible' || field.type === 'row') return fieldsOf(field.fields, prefix)
    if ((field.type === 'group' || field.type === 'array') && 'name' in field) {
      return [{ ...field, path: `${prefix}${field.name}` }, ...fieldsOf(field.fields, `${prefix}${field.name}.`)]
    }
    return 'name' in field ? [{ ...field, path: `${prefix}${field.name}` }] : []
  })
}

function namedField(collection: CollectionConfig, path: string) {
  const field = fieldsOf(collection.fields).find((entry) => entry.path === path)
  if (!field) throw new Error(`Missing field: ${path}`)
  return field
}

function optionValues(collection: CollectionConfig, path: string): string[] {
  return (namedField(collection, path) as { options: ({ value: string } | string)[] }).options.map((option) =>
    typeof option === 'string' ? option : option.value,
  )
}

function user(role: 'admin' | 'editor' | 'learner') {
  return { accountStatus: 'active', collection: 'users', id: 7, role }
}

function accessArgs(who: null | ReturnType<typeof user>) {
  return { req: { user: who } as PayloadRequest } as never
}

async function validate(collection: CollectionConfig, path: string, value: unknown) {
  const check = (namedField(collection, path) as { validate?: (value: unknown, options: unknown) => unknown }).validate
  if (!check) throw new Error(`${path} has no validation`)
  return check(value, { req: { t: (key: string) => key } })
}

type BeforeChange = NonNullable<NonNullable<CollectionConfig['hooks']>['beforeChange']>[number]

async function save<TRow extends { importKey: string }>(
  collection: CollectionConfig,
  rules: ImportedCollection<TRow>,
  imported: Row,
  data: Row,
) {
  const originalDoc = { ...imported, id: 1, ...importFingerprintOf(rules, imported) }
  let result = data
  for (const hook of (collection.hooks?.beforeChange ?? []) as BeforeChange[]) {
    result = (await hook({
      collection,
      context: {},
      data: result,
      operation: 'update',
      originalDoc,
      req: { context: {} } as PayloadRequest,
    } as unknown as Parameters<BeforeChange>[0])) as Row
  }
  return result
}

/** What every imported collection of #33 shares: import key, bookkeeping, archive, access, drafts. */
function importedCollectionChecks(collection: CollectionConfig) {
  test('the import key is read-only: only the Wörter import writes it', async () => {
    const field = namedField(collection, 'importKey')
    if (!('access' in field) || !('admin' in field)) throw new Error('Unexpected importKey')
    expect(field.admin?.readOnly).toBe(true)
    expect(await field.access?.update?.(accessArgs(user('admin')))).toBe(false)
    expect(field).toMatchObject({ index: true, unique: true })
  })

  test("keeps the Wörter import's bookkeeping, an archive instead of deletion, drafts and versions", () => {
    for (const name of ['importFingerprint', 'edited', 'openImportConflict', 'archivedByImport']) {
      expect(namedField(collection, name)).toMatchObject({ name })
    }
    expect(namedField(collection, 'lifecycleStatus')).toMatchObject({ defaultValue: 'active', type: 'select' })
    expect(collection.versions).toMatchObject({ drafts: expect.anything() })
  })

  test('anyone reads active published documents; editors write drafts; only admins delete', async () => {
    expect(await collection.access?.read?.(accessArgs(null))).toEqual({
      and: [{ _status: { equals: 'published' } }, { lifecycleStatus: { equals: 'active' } }],
    })
    expect(await collection.access?.update?.(accessArgs(user('editor')))).toBe(true)
    expect(await collection.access?.delete?.(accessArgs(user('editor')))).toBe(false)
    expect(collection.hooks?.beforeOperation).toContain(enforceEditorDrafts)
  })
}

const mistake: Row = {
  category: 'Leicht zu verwechselnde Wörter',
  correct: null,
  correction: 'schön',
  englishMessage: 'In the set phrase ganz schön the word is schön.',
  germanMessage: 'Meinten Sie „schön“?',
  importKey: '110',
  learnerRelevant: true,
  link: 'https://community.languagetool.org/rule/show/SCHON_SCHÖN?lang=de',
  relevance: 'vocabulary',
  ruleId: 'SCHON_SCHÖN[4]',
  source: 'languagetool',
  title: 'schonen vs. schönen',
  topic: null,
  words: { confused: [57], right: [120] },
  wrong: 'Das ist ganz [schon] teuer.',
}

describe('grammar mistakes collection', () => {
  test("holds the mistake's sentences, messages, relevance, topic and its right and confused words", () => {
    expect(GrammarMistakes.slug).toBe('grammar-mistakes')
    for (const path of ['wrong', 'correct', 'germanMessage', 'englishMessage']) {
      expect(namedField(GrammarMistakes, path)).toMatchObject({ type: 'textarea' })
    }
    for (const path of ['title', 'correction', 'ruleId', 'category', 'link']) {
      expect(namedField(GrammarMistakes, path)).toMatchObject({ type: 'text' })
    }
    expect(optionValues(GrammarMistakes, 'source')).toEqual(['languagetool', 'worter'])
    expect(optionValues(GrammarMistakes, 'relevance')).toEqual([
      'learner',
      'vocabulary',
      'typo',
      'spelling-rule',
      'idiom',
      'loanword',
      'rare-word',
      'abbreviation',
      'advanced',
      'style',
      'proper-name',
    ])
    expect(namedField(GrammarMistakes, 'learnerRelevant')).toMatchObject({ index: true, type: 'checkbox' })
    expect(namedField(GrammarMistakes, 'topic')).toMatchObject({
      index: true,
      relationTo: 'grammar-topics',
      type: 'relationship',
    })
    for (const path of ['words.right', 'words.confused']) {
      expect(namedField(GrammarMistakes, path)).toMatchObject({
        hasMany: true,
        index: true,
        relationTo: 'words',
        type: 'relationship',
      })
    }
  })

  test('the link must be an https link: the pages render it as one', async () => {
    expect(await validate(GrammarMistakes, 'link', 'https://community.languagetool.org/rule/show/X')).toBe(true)
    expect(await validate(GrammarMistakes, 'link', null)).toBe(true)
    expect(await validate(GrammarMistakes, 'link', 'http://www.spiegel.de/kultur')).toEqual(expect.any(String))
    expect(await validate(GrammarMistakes, 'link', 'javascript:alert(1)')).toEqual(expect.any(String))
  })

  importedCollectionChecks(GrammarMistakes)

  test('a save that changes an imported field marks the mistake edited', async () => {
    expect((await save(GrammarMistakes, importedGrammarMistakes, mistake, { correction: 'schön' })).edited).toBe(false)
    expect((await save(GrammarMistakes, importedGrammarMistakes, mistake, { words: { confused: [], right: [120] } })).edited).toBe(
      true,
    )
  })
})

const learnerError: Row = {
  description: 'Articles: missing, extra or wrong article',
  errorType: 'G_Art',
  examples: [{ correctedSentence: 'Ich habe einen Hund.', learnerSentence: 'Ich habe [ein] Hund.', level: 'A1', textId: null, topic: 3 }],
  importKey: 'G_Art',
  levels: [{ errors: 49, level: 'A1', per100Words: 2.22, texts: 57, words: 2212 }],
  topic: 3,
}

describe('learner errors collection', () => {
  test('holds an error type with its topic, its figures per CEFR level and its learner sentences', () => {
    expect(LearnerErrors.slug).toBe('learner-errors')
    expect(namedField(LearnerErrors, 'errorType')).toMatchObject({ required: true, type: 'text' })
    expect(namedField(LearnerErrors, 'description')).toMatchObject({ type: 'textarea' })
    expect(namedField(LearnerErrors, 'topic')).toMatchObject({ relationTo: 'grammar-topics', type: 'relationship' })
    expect(namedField(LearnerErrors, 'levels')).toMatchObject({ type: 'array' })
    expect(optionValues(LearnerErrors, 'levels.level')).toEqual(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'])
    for (const path of ['texts', 'words', 'errors', 'per100Words']) {
      expect(namedField(LearnerErrors, `levels.${path}`)).toMatchObject({ type: 'number' })
    }
    expect(namedField(LearnerErrors, 'examples')).toMatchObject({ type: 'array' })
    for (const path of ['learnerSentence', 'correctedSentence']) {
      expect(namedField(LearnerErrors, `examples.${path}`)).toMatchObject({ required: true, type: 'textarea' })
    }
    expect(optionValues(LearnerErrors, 'examples.level')).toEqual(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'])
    expect(namedField(LearnerErrors, 'examples.textId')).toMatchObject({ type: 'text' })
    // A topic page finds its learner sentences by this column.
    expect(namedField(LearnerErrors, 'examples.topic')).toMatchObject({
      index: true,
      relationTo: 'grammar-topics',
      type: 'relationship',
    })
  })

  test("Wörter's figures per level are measured figures: read-only, written only by the import", async () => {
    const levels = namedField(LearnerErrors, 'levels')
    if (!('access' in levels) || !('admin' in levels)) throw new Error('Unexpected levels')
    expect(levels.admin).toMatchObject({ readOnly: true })
    expect(await levels.access?.update?.(accessArgs(user('admin')))).toBe(false)
    expect(await levels.access?.create?.(accessArgs(user('admin')))).toBe(false)
  })

  importedCollectionChecks(LearnerErrors)

  test('a save that changes an imported field marks the error type edited', async () => {
    expect((await save(LearnerErrors, importedLearnerErrors, learnerError, { description: learnerError.description })).edited).toBe(
      false,
    )
    const examples = learnerError.examples as Row[]
    expect(
      (await save(LearnerErrors, importedLearnerErrors, learnerError, {
        examples: [{ ...examples[0], correctedSentence: 'Ich habe einen kleinen Hund.' }],
      })).edited,
    ).toBe(true)
  })
})

const falseFriend: Row = {
  englishWordGerman: 'auch',
  example: 'Also haben wir uns für die Alternative entschieden.',
  german: 'also',
  importKey: 'also',
  means: 'thus; therefore; so',
  notMeans: 'also',
  word: 31,
}

describe('false friends collection', () => {
  test('holds the German, what it means and does not mean, the English word’s German, an example and its word', () => {
    expect(FalseFriends.slug).toBe('false-friends')
    expect(namedField(FalseFriends, 'german')).toMatchObject({ index: true, required: true, type: 'text' })
    for (const path of ['means', 'notMeans', 'englishWordGerman']) {
      expect(namedField(FalseFriends, path)).toMatchObject({ type: 'text' })
    }
    expect(namedField(FalseFriends, 'example')).toMatchObject({ type: 'textarea' })
    expect(namedField(FalseFriends, 'word')).toMatchObject({ relationTo: 'words', type: 'relationship' })
  })

  importedCollectionChecks(FalseFriends)

  test('a save that changes an imported field marks the false friend edited', async () => {
    expect((await save(FalseFriends, importedFalseFriends, falseFriend, { german: 'also' })).edited).toBe(false)
    expect((await save(FalseFriends, importedFalseFriends, falseFriend, { means: 'so' })).edited).toBe(true)
  })
})
