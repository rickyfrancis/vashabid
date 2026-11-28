import type { Field, PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { Words } from '../../../collections/Words'
import { importFingerprint } from '../worter-import/fingerprint'
import { importedWords } from '../worter-import/words'

function find(fields: Field[], path: string[]): Field | undefined {
  const [name, ...rest] = path
  for (const field of fields) {
    if ('name' in field && field.name === name) {
      if (rest.length === 0) return field
      if ('fields' in field) return find(field.fields, rest)
      return undefined
    }
    if (field.type === 'tabs') {
      const nested = find(field.tabs.flatMap((tab) => tab.fields), path)
      if (nested) return nested
    }
    if (field.type === 'collapsible' || field.type === 'row') {
      const nested = find(field.fields, path)
      if (nested) return nested
    }
  }
  return undefined
}

function wordField(path: string) {
  const field = find(Words.fields, path.split('.'))
  if (!field) throw new Error(`Missing field: ${path}`)
  return field
}

function shownFor(path: string, wordType: string): boolean {
  const field = wordField(path)
  const condition = 'admin' in field ? field.admin?.condition : undefined
  if (!condition) throw new Error(`${path} has no condition`)
  return Boolean(condition({ wordType }, {} as never, {} as never))
}

describe('words collection: noun forms', () => {
  test('a noun holds its article, every article, genitive, plural only, singular only and its case forms', () => {
    expect(shownFor('noun', 'noun')).toBe(true)
    expect(shownFor('noun', 'verb')).toBe(false)
    expect(wordField('noun.article')).toMatchObject({ options: ['der', 'die', 'das'], type: 'select' })
    expect(wordField('noun.allArticles')).toMatchObject({ hasMany: true, type: 'select' })
    expect(wordField('noun.genitive')).toMatchObject({ type: 'text' })
    expect(wordField('noun.pluralOnly')).toMatchObject({ type: 'checkbox' })
    expect(wordField('noun.singularOnly')).toMatchObject({ type: 'checkbox' })
    expect(wordField('noun.cases')).toMatchObject({ type: 'array' })
    expect(wordField('noun.cases.grammaticalCase')).toMatchObject({
      options: [
        { label: 'Nominativ', value: 'nominative' },
        { label: 'Akkusativ', value: 'accusative' },
        { label: 'Dativ', value: 'dative' },
        { label: 'Genitiv', value: 'genitive' },
      ],
      required: true,
      type: 'select',
    })
    expect(wordField('noun.cases.number')).toMatchObject({ required: true, type: 'select' })
    // Search by any form (#29) indexes the form as it is.
    expect(wordField('noun.cases.form')).toMatchObject({ index: true, required: true, type: 'text' })
  })

  test('a noun links to the gender rule its ending follows, or is an exception, with its plural pattern and issue', () => {
    expect(wordField('noun.genderRule')).toMatchObject({
      maxDepth: 0,
      relationTo: 'gender-rules',
      type: 'relationship',
    })
    expect(wordField('noun.genderException')).toMatchObject({ type: 'checkbox' })
    expect(wordField('noun.pluralPattern')).toMatchObject({ type: 'text' })
    expect(wordField('noun.pluralIssue')).toMatchObject({ type: 'text' })
  })

  test("an editor's change of a case form marks the word edited", async () => {
    type BeforeChange = NonNullable<NonNullable<typeof Words.hooks>['beforeChange']>[number]
    const imported = {
      batch: 2,
      cefrEstimated: false,
      cefrLevel: 'A1',
      english: { meanings: [{ meaning: 'woman' }] },
      gender: 'die',
      headword: 'die Frau',
      importKey: 'Frau|noun',
      lemma: 'Frau',
      noun: {
        allArticles: ['die'],
        article: 'die',
        cases: [{ form: 'die Frau', grammaticalCase: 'nominative', id: 'row-1', number: 'singular' }],
        genderException: false,
        genderRule: null,
        genitive: 'Frau',
        pluralIssue: null,
        pluralOnly: false,
        pluralPattern: '-(e)n',
        singularOnly: false,
      },
      pluralForm: 'Frauen',
      rank: 112,
      usageLabels: [],
      wordType: 'noun',
    }
    const fingerprint = importFingerprint(importedWords.importedValues(imported))
    const save = async (data: Record<string, unknown>) => {
      let result = data
      for (const hook of (Words.hooks?.beforeChange ?? []) as BeforeChange[]) {
        result = await hook({
          collection: Words,
          context: {},
          data: result,
          operation: 'update',
          originalDoc: { ...imported, id: 1, importFingerprint: fingerprint },
          req: { context: {} } as PayloadRequest,
        } as unknown as Parameters<BeforeChange>[0])
      }
      return result.edited
    }

    expect(await save({ _status: 'published' })).toBe(false)
    expect(
      await save({
        _status: 'published',
        noun: { ...imported.noun, cases: [{ ...imported.noun.cases[0], form: 'die Fraue' }] },
      }),
    ).toBe(true)
  })
})

describe('words collection: adjective and preposition forms', () => {
  test('an adjective (or a comparing adverb) holds its comparative, superlative and declension table', () => {
    expect(shownFor('adjective', 'adjective')).toBe(true)
    expect(shownFor('adjective', 'adverb')).toBe(true)
    expect(shownFor('adjective', 'noun')).toBe(false)
    expect(wordField('adjective.comparative')).toMatchObject({ type: 'text' })
    expect(wordField('adjective.superlative')).toMatchObject({ type: 'text' })
    expect(wordField('adjective.declension')).toMatchObject({ type: 'array' })
    expect(wordField('adjective.declension.declension')).toMatchObject({
      options: [
        { label: 'Strong', value: 'strong' },
        { label: 'Weak', value: 'weak' },
        { label: 'Mixed', value: 'mixed' },
      ],
      required: true,
      type: 'select',
    })
    expect(wordField('adjective.declension.grammaticalCase')).toMatchObject({ required: true, type: 'select' })
    expect(wordField('adjective.declension.gender')).toMatchObject({
      options: [
        { label: 'Masculine', value: 'masculine' },
        { label: 'Feminine', value: 'feminine' },
        { label: 'Neuter', value: 'neuter' },
        { label: 'Plural', value: 'plural' },
      ],
      required: true,
      type: 'select',
    })
    expect(wordField('adjective.declension.form')).toMatchObject({ index: true, required: true, type: 'text' })
  })

  test('a preposition or contraction holds the cases it governs, its case note and what it contracts', () => {
    expect(shownFor('preposition', 'preposition')).toBe(true)
    expect(shownFor('preposition', 'preposition-contraction')).toBe(true)
    expect(shownFor('preposition', 'verb')).toBe(false)
    expect(wordField('preposition.governedCases')).toMatchObject({ hasMany: true, type: 'select' })
    expect(wordField('preposition.caseNote')).toMatchObject({ type: 'textarea' })
    expect(wordField('preposition.contractionOf')).toMatchObject({ type: 'text' })
  })
})
