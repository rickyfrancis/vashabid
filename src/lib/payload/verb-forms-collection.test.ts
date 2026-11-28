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

describe('words collection: verb forms', () => {
  test('only a verb shows the verb group', () => {
    const field = wordField('verb')
    const condition = 'admin' in field ? field.admin?.condition : undefined
    if (!condition) throw new Error('verb has no condition')

    expect(condition({ wordType: 'verb' }, {} as never, {} as never)).toBe(true)
    expect(condition({ wordType: 'noun' }, {} as never, {} as never)).toBe(false)
  })

  test('a verb holds its principal parts, auxiliary with its note, ablaut, strong class and verb type, editable', () => {
    for (const name of ['present3sg', 'praeteritum', 'partizip2', 'ablaut', 'presentChange', 'separablePrefix']) {
      expect(wordField(`verb.${name}`)).toMatchObject({ type: 'text' })
    }
    expect(wordField('verb.auxiliaries')).toMatchObject({
      hasMany: true,
      options: [
        { label: 'haben', value: 'haben' },
        { label: 'sein', value: 'sein' },
      ],
      type: 'select',
    })
    expect(wordField('verb.auxiliaryNote')).toMatchObject({ type: 'textarea' })
    expect(wordField('verb.strongClass')).toMatchObject({ max: 7, min: 1, type: 'number' })
    expect(wordField('verb.verbType')).toMatchObject({
      options: [
        { label: 'Regular', value: 'regular' },
        { label: 'Irregular (strong)', value: 'strong' },
        { label: 'Irregular (mixed)', value: 'mixed' },
      ],
      type: 'select',
    })
    expect(wordField('verb.separable')).toMatchObject({ type: 'checkbox' })
    expect(wordField('verb.irregular')).toMatchObject({ type: 'checkbox' })
    expect(wordField('verb.partizip2')).not.toHaveProperty('access')
  })

  test('the full conjugation is one row per tense or mood × person, its form indexed for search', () => {
    expect(wordField('verb.conjugation')).toMatchObject({ type: 'array' })
    expect(wordField('verb.conjugation.tense')).toMatchObject({ required: true, type: 'select' })
    const tense = wordField('verb.conjugation.tense') as { options: { label: string; value: string }[] }
    expect(tense.options.map((option) => option.label)).toEqual([
      'Präsens',
      'Präteritum',
      'Perfekt',
      'Plusquamperfekt',
      'Futur I',
      'Futur II',
      'Konjunktiv I',
      'Konjunktiv II',
      'Konjunktiv II (würde)',
      'Imperativ',
    ])
    const person = wordField('verb.conjugation.person') as { options: { label: string }[] }
    expect(person.options.map((option) => option.label)).toEqual([
      'ich',
      'du',
      'er/sie/es',
      'wir',
      'ihr',
      'sie/Sie',
      'Sie',
    ])
    // Search by any form (#29) indexes the form as it is (fängt an, geh! / gehe!).
    expect(wordField('verb.conjugation.form')).toMatchObject({ index: true, required: true, type: 'text' })
  })

  test('valency: transitivity, meaning patterns and prepositions with their case; reflexive and its use', () => {
    expect(wordField('verb.transitivity')).toMatchObject({ type: 'select' })
    expect(wordField('verb.meaningPatterns')).toMatchObject({ type: 'array' })
    expect(wordField('verb.meaningPatterns.englishMeaning')).toMatchObject({ required: false, type: 'text' })
    expect(wordField('verb.meaningPatterns.pattern')).toMatchObject({ required: true, type: 'text' })
    expect(wordField('verb.prepositions')).toMatchObject({ type: 'array' })
    expect(wordField('verb.prepositions.preposition')).toMatchObject({ required: true, type: 'text' })
    expect(wordField('verb.prepositions.grammaticalCase')).toMatchObject({ type: 'select' })
    expect(wordField('verb.reflexive')).toMatchObject({
      options: [
        { label: 'sich', value: 'accusative' },
        { label: 'sich (Dat)', value: 'dative' },
      ],
      type: 'select',
    })
    expect(wordField('verb.reflexiveUse')).toMatchObject({
      options: [
        { label: 'Only reflexive', value: 'only' },
        { label: 'Often reflexive', value: 'often' },
        { label: 'Also reflexive', value: 'also' },
      ],
      type: 'select',
    })
  })

  test.each(['objectCases', 'reflexiveShare'])(
    'the measured figure %s is read-only in the admin and written only by the Wörter import',
    (name) => {
      const field = wordField(`verb.${name}`) as Field & {
        access?: { create?: (args: never) => boolean; update?: (args: never) => boolean }
        admin?: { readOnly?: boolean }
      }

      expect(field.admin?.readOnly).toBe(true)
      expect(field.access?.create?.({} as never)).toBe(false)
      expect(field.access?.update?.({} as never)).toBe(false)
    },
  )

  test("an editor's change of a conjugation cell marks the verb edited", async () => {
    type BeforeChange = NonNullable<NonNullable<typeof Words.hooks>['beforeChange']>[number]
    const imported = {
      batch: 1,
      cefrEstimated: false,
      cefrLevel: 'A1',
      english: { meanings: [{ meaning: 'go' }] },
      gender: null,
      headword: 'gehen',
      importKey: 'gehen|verb',
      lemma: 'gehen',
      rank: 34,
      usageLabels: [],
      verb: {
        auxiliaries: ['sein'],
        conjugation: [{ form: 'gehe', id: 'row-1', person: 'first-singular', tense: 'present' }],
        partizip2: 'gegangen',
      },
      wordType: 'verb',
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
        verb: { ...imported.verb, conjugation: [{ ...imported.verb.conjugation[0], form: 'geh' }] },
      }),
    ).toBe(true)
  })
})
