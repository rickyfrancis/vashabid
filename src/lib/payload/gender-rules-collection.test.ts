import type { Field, PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { GenderRules } from '../../../collections/GenderRules'
import { importFingerprint } from '../worter-import/fingerprint'
import { importedGenderRules } from '../worter-import/gender-rules'

function fieldsOf(fields: Field[]): Field[] {
  return fields.flatMap((field) => {
    if (field.type === 'tabs') return fieldsOf(field.tabs.flatMap((tab) => tab.fields))
    if (field.type === 'collapsible' || field.type === 'row') return fieldsOf(field.fields)
    return [field]
  })
}

function namedField(name: string) {
  const field = fieldsOf(GenderRules.fields).find((entry) => 'name' in entry && entry.name === name)
  if (!field) throw new Error(`Missing field: ${name}`)
  return field
}

function user(role: 'admin' | 'editor' | 'learner') {
  return { accountStatus: 'active', collection: 'users', id: 7, role }
}

function accessArgs(who: null | ReturnType<typeof user>) {
  return { req: { user: who } as PayloadRequest } as never
}

const measuredFigures = [
  'reliability',
  'nouns',
  'families',
  'familyExceptions',
  'typeReliability',
  'listWords',
  'listWordExceptions',
]

describe('gender rules collection', () => {
  test('holds the endings that predict a gender, published with drafts and versions', () => {
    expect(GenderRules.slug).toBe('gender-rules')
    expect(GenderRules.versions).toEqual({
      drafts: { autosave: false, validate: false },
      maxPerDoc: 50,
    })
    expect(GenderRules.admin).toMatchObject({ useAsTitle: 'ending' })
    expect(GenderRules.defaultSort).toEqual(['-listWords', 'ending'])
    expect(namedField('ending')).toMatchObject({ required: true, type: 'text' })
    expect(namedField('article')).toMatchObject({
      options: ['der', 'die', 'das'],
      required: true,
      type: 'select',
    })
    for (const name of ['examples', 'exceptionsExample', 'note']) {
      expect(namedField(name)).toMatchObject({ name })
    }
    expect(namedField('listedOnWikipedia')).toMatchObject({ type: 'checkbox' })
  })

  test("shows Wörter's measured figures read-only: only the import writes them", async () => {
    for (const name of [...measuredFigures, 'importKey']) {
      const field = namedField(name)
      if (!('access' in field) || !('admin' in field)) throw new Error(`Unexpected ${name}`)
      expect(field.admin?.readOnly).toBe(true)
      for (const role of ['admin', 'editor'] as const) {
        expect(await field.access?.create?.(accessArgs(user(role)))).toBe(false)
        expect(await field.access?.update?.(accessArgs(user(role)))).toBe(false)
      }
    }
    expect(namedField('importKey')).toMatchObject({ index: true, unique: true })
  })

  test("keeps the Wörter import's bookkeeping and an archive instead of deletion", () => {
    for (const name of ['importFingerprint', 'edited', 'openImportConflict', 'archivedByImport']) {
      expect(namedField(name)).toMatchObject({ name })
    }
    expect(namedField('lifecycleStatus')).toMatchObject({ defaultValue: 'active', type: 'select' })
  })

  test('anyone reads active published rules; editors write drafts; only admins delete', async () => {
    const read = GenderRules.access?.read
    expect(await read?.(accessArgs(null))).toEqual({
      and: [{ _status: { equals: 'published' } }, { lifecycleStatus: { equals: 'active' } }],
    })
    expect(await read?.(accessArgs(user('editor')))).toBe(true)
    expect(await GenderRules.access?.update?.(accessArgs(user('editor')))).toBe(true)
    expect(await GenderRules.access?.delete?.(accessArgs(user('editor')))).toBe(false)
    expect(await GenderRules.access?.delete?.(accessArgs(user('admin')))).toBe(true)
  })

  test('a save that changes an imported field marks the rule edited', async () => {
    type BeforeChange = NonNullable<NonNullable<typeof GenderRules.hooks>['beforeChange']>[number]
    const imported = {
      article: 'die',
      ending: '-ung',
      examples: 'die Ordnung',
      exceptionsExample: null,
      families: 1838,
      familyExceptions: 8,
      importKey: '-ung',
      listedOnWikipedia: true,
      listWordExceptions: 0,
      listWords: 570,
      note: null,
      nouns: 5332,
      reliability: 0.996,
      typeReliability: 0.998,
    }
    const fingerprint = importFingerprint(importedGenderRules.importedValues(imported))
    const save = async (data: Record<string, unknown>) => {
      let result = data
      for (const hook of (GenderRules.hooks?.beforeChange ?? []) as BeforeChange[]) {
        result = await hook({
          collection: GenderRules,
          context: {},
          data: result,
          operation: 'update',
          originalDoc: { ...imported, id: 1, importFingerprint: fingerprint },
          req: { context: {} } as PayloadRequest,
        } as unknown as Parameters<BeforeChange>[0])
      }
      return result.edited
    }

    expect(await save({ _status: 'published', note: null })).toBe(false)
    expect(await save({ _status: 'published', note: 'nouns from verbs' })).toBe(true)
  })
})
