import type { Field, PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { GradedInputLinks } from '../../../collections/GradedInputLinks'
import { enforceEditorDrafts } from '../../../collections/hooks/content'
import { importedGradedInputLinks } from '../worter-import/graded-input-links'
import { importFingerprintOf } from '../worter-import/imported-collection'

type Row = Record<string, unknown>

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
  const field = fieldsOf(GradedInputLinks.fields).find((entry) => entry.path === path)
  if (!field) throw new Error(`Missing field: ${path}`)
  return field
}

function optionValues(path: string): string[] {
  return (namedField(path) as { options: ({ value: string } | string)[] }).options.map((option) =>
    typeof option === 'string' ? option : option.value,
  )
}

function user(role: 'admin' | 'editor' | 'learner') {
  return { accountStatus: 'active', collection: 'users', id: 7, role }
}

function accessArgs(who: null | ReturnType<typeof user>) {
  return { req: { user: who } as PayloadRequest } as never
}

async function validate(path: string, value: unknown) {
  const check = (namedField(path) as { validate?: (value: unknown, options: unknown) => unknown }).validate
  if (!check) throw new Error(`${path} has no validation`)
  return check(value, { req: { t: (key: string) => key } })
}

const imported: Row = {
  account: 'optional',
  batches: { from: 1, until: 15 },
  cefr: { max: 'A1', min: 'A1' },
  checkedDate: '2026-11-24T12:00:00.000Z',
  description: 'Video course for beginners.',
  free: true,
  importKey: 'dw-nicos-weg-a1',
  kinds: ['video', 'text'],
  levelBy: 'publisher',
  licenseNote: '© Deutsche Welle.',
  maintained: 'complete',
  name: 'Nicos Weg A1',
  order: 0,
  publisher: 'Deutsche Welle',
  termsUrl: null,
  transcript: 'full',
  url: 'https://learngerman.dw.com/en/nicos-weg/c-36519789',
}

type BeforeChange = NonNullable<NonNullable<typeof GradedInputLinks.hooks>['beforeChange']>[number]

async function save(data: Row) {
  const originalDoc = { ...imported, id: 1, ...importFingerprintOf(importedGradedInputLinks, imported) }
  let result = data
  for (const hook of (GradedInputLinks.hooks?.beforeChange ?? []) as BeforeChange[]) {
    result = (await hook({
      collection: GradedInputLinks,
      context: {},
      data: result,
      operation: 'update',
      originalDoc,
      req: { context: {} } as PayloadRequest,
    } as unknown as Parameters<BeforeChange>[0])) as Row
  }
  return result
}

describe('graded-input links collection', () => {
  test('holds the name, publisher, link, CEFR range, kinds and the batches the source fits, with drafts and versions', () => {
    expect(GradedInputLinks.slug).toBe('graded-input-links')
    expect(GradedInputLinks.versions).toMatchObject({ drafts: expect.anything() })
    for (const path of ['name', 'publisher', 'url']) expect(namedField(path)).toMatchObject({ required: true, type: 'text' })
    expect(namedField('description')).toMatchObject({ type: 'textarea' })
    expect(namedField('licenseNote')).toMatchObject({ type: 'textarea' })
    expect(namedField('termsUrl')).toMatchObject({ type: 'text' })
    expect(namedField('kinds')).toMatchObject({ hasMany: true, type: 'select' })
    expect(optionValues('kinds')).toEqual(['video', 'audio', 'podcast', 'text'])
    expect(optionValues('cefr.min')).toEqual(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'])
    expect(optionValues('cefr.max')).toEqual(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'])
    expect(optionValues('levelBy')).toEqual(['publisher', 'estimate'])
    expect(optionValues('transcript')).toEqual(['full', 'subtitles', 'paid', 'none'])
    expect(optionValues('account')).toEqual(['none', 'optional'])
    expect(optionValues('maintained')).toEqual(['active', 'complete'])
    expect(namedField('free')).toMatchObject({ type: 'checkbox' })
    expect(namedField('batches.from')).toMatchObject({ index: true, required: true, type: 'number' })
    expect(namedField('batches.until')).toMatchObject({ type: 'number' })
    expect(namedField('checkedDate')).toMatchObject({ type: 'date' })
    expect(namedField('order')).toMatchObject({ type: 'number' })
  })

  test('links must be web links: a page renders them as links', async () => {
    for (const path of ['url', 'termsUrl']) {
      expect(await validate(path, 'https://learngerman.dw.com/en/nicos-weg')).toBe(true)
      expect(await validate(path, 'http://example.org')).toBe(true)
      expect(await validate(path, 'javascript:alert(1)')).toEqual(expect.any(String))
      expect(await validate(path, 'learngerman.dw.com')).toEqual(expect.any(String))
    }
    expect(await validate('termsUrl', null)).toBe(true)
  })

  test('the import key is read-only: only the Wörter import writes it', async () => {
    const field = namedField('importKey')
    if (!('access' in field) || !('admin' in field)) throw new Error('Unexpected importKey')
    expect(field.admin?.readOnly).toBe(true)
    expect(await field.access?.update?.(accessArgs(user('admin')))).toBe(false)
    expect(field).toMatchObject({ index: true, unique: true })
  })

  test("keeps the Wörter import's bookkeeping and an archive instead of deletion", () => {
    for (const name of ['importFingerprint', 'edited', 'openImportConflict', 'archivedByImport']) {
      expect(namedField(name)).toMatchObject({ name })
    }
    expect(namedField('lifecycleStatus')).toMatchObject({ defaultValue: 'active', type: 'select' })
  })

  test('anyone reads active published links; editors write drafts; only admins delete', async () => {
    expect(await GradedInputLinks.access?.read?.(accessArgs(null))).toEqual({
      and: [{ _status: { equals: 'published' } }, { lifecycleStatus: { equals: 'active' } }],
    })
    expect(await GradedInputLinks.access?.update?.(accessArgs(user('editor')))).toBe(true)
    expect(await GradedInputLinks.access?.delete?.(accessArgs(user('editor')))).toBe(false)
    expect(GradedInputLinks.hooks?.beforeOperation).toContain(enforceEditorDrafts)
  })

  test('a save that changes an imported field marks the link edited', async () => {
    expect((await save({ description: 'Video course for beginners.' })).edited).toBe(false)
    expect((await save({ batches: { from: 2, until: 15 } })).edited).toBe(true)
  })
})
