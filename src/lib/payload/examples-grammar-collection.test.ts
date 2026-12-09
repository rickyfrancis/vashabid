import type { Field, PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { Examples } from '../../../collections/Examples'
import { importedExamples } from '../worter-import/examples'
import { importFingerprint } from '../worter-import/fingerprint'

function fieldsOf(fields: Field[], prefix = ''): (Field & { path: string })[] {
  return fields.flatMap((field) => {
    if (field.type === 'tabs') return fieldsOf(field.tabs.flatMap((tab) => tab.fields), prefix)
    if (field.type === 'collapsible' || field.type === 'row') return fieldsOf(field.fields, prefix)
    if (field.type === 'group' && 'name' in field) {
      return [{ ...field, path: `${prefix}${field.name}` }, ...fieldsOf(field.fields, `${prefix}${field.name}.`)]
    }
    return 'name' in field ? [{ ...field, path: `${prefix}${field.name}` }] : []
  })
}

function namedField(path: string) {
  const field = fieldsOf(Examples.fields).find((entry) => entry.path === path)
  if (!field) throw new Error(`Missing field: ${path}`)
  return field
}

type Validate = (value: unknown, options: unknown) => Promise<string | true> | string | true

function ownerCheck(path: 'grammarTopic' | 'word') {
  const validate = (namedField(path) as { validate?: Validate }).validate
  if (!validate) throw new Error(`${path} has no validation`)
  return (data: Record<string, unknown>) =>
    validate(data[path] ?? null, { data, req: { context: {} }, siblingData: data })
}

type BeforeChange = NonNullable<NonNullable<typeof Examples.hooks>['beforeChange']>[number]

const grammarExample = {
  english: { translation: "Who's that girl?" },
  germanSentence: 'Wer ist das Mädchen da?',
  grammarTopic: 3,
  grammarTopics: [3],
  importKey: 'noun-gender|Wer ist das Mädchen da?',
  kind: 'learner-sentence',
  meaningId: null,
  news: { articleUrl: null, date: null },
  order: 0,
  recordingUrl: null,
  scores: { allWordsMaxBatch: 3, otherWordsMaxBatch: null, unknownWords: null },
  word: null,
}

async function save(data: Record<string, unknown>) {
  const originalDoc = {
    ...grammarExample,
    id: 1,
    importFingerprint: importFingerprint(importedExamples.importedValues(grammarExample)),
  }
  let result = data
  for (const hook of (Examples.hooks?.beforeChange ?? []) as BeforeChange[]) {
    result = await hook({
      collection: Examples,
      context: {},
      data: result,
      operation: 'update',
      originalDoc,
      req: { context: {} } as PayloadRequest,
    } as unknown as Parameters<BeforeChange>[0])
  }
  return result
}

describe('examples collection: grammar topics', () => {
  test('an example belongs to a word or a grammar topic', () => {
    expect(namedField('word')).toMatchObject({ relationTo: 'words', type: 'relationship' })
    expect(namedField('word')).not.toMatchObject({ required: true })
    expect(namedField('grammarTopic')).toMatchObject({
      hasMany: false,
      index: true,
      relationTo: 'grammar-topics',
      type: 'relationship',
    })
  })

  test('exactly one of word and grammar topic, checked on save', async () => {
    for (const path of ['word', 'grammarTopic'] as const) {
      const check = ownerCheck(path)
      expect(await check({ grammarTopic: null, word: 34 })).toBe(true)
      expect(await check({ grammarTopic: 3, word: null })).toBe(true)
      expect(await check({ grammarTopic: { id: 3 }, word: undefined })).toBe(true)
      expect(await check({ grammarTopic: null, word: null })).toBe(
        'An example belongs to a word or a grammar topic: pick one.',
      )
      expect(await check({ grammarTopic: 3, word: 34 })).toBe(
        'An example belongs to a word or a grammar topic, not both.',
      )
    }
  })

  test('every example lists the grammar topics in it, and the list filters by them (an indexed query)', () => {
    expect(namedField('grammarTopics')).toMatchObject({
      hasMany: true,
      index: true,
      relationTo: 'grammar-topics',
      type: 'relationship',
    })
    for (const path of ['grammarTopic', 'grammarTopics']) {
      expect((namedField(path) as { admin?: { disableListFilter?: boolean } }).admin?.disableListFilter).not.toBe(
        true,
      )
    }
    expect(Examples.admin?.defaultColumns).toEqual(expect.arrayContaining(['word', 'grammarTopic']))
  })

  test("the highest batch of all its words is a measured figure: read-only, written only by the Wörter import", async () => {
    const field = namedField('scores.allWordsMaxBatch')
    expect(field).toMatchObject({ admin: { readOnly: true }, type: 'number' })
    for (const role of ['admin', 'editor'] as const) {
      const args = { req: { user: { collection: 'users', id: 7, role } } as PayloadRequest } as never
      const access = (field as { access?: { create?: (args: never) => unknown; update?: (args: never) => unknown } })
        .access
      expect(await access?.create?.(args)).toBe(false)
      expect(await access?.update?.(args)).toBe(false)
    }
  })

  test('a save that changes the grammar topics in it or its owner marks the example edited', async () => {
    expect((await save({ _status: 'published', grammarTopics: [3] })).edited).toBe(false)
    expect((await save({ _status: 'published', grammarTopics: [3, 9] })).edited).toBe(true)
    expect((await save({ _status: 'published', grammarTopic: 9 })).edited).toBe(true)
  })
})
