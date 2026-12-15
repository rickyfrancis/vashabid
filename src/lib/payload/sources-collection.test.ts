import type { Field, PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { enforceEditorDrafts } from '../../../collections/hooks/content'
import { Sources } from '../../../collections/Sources'
import { importFingerprintOf } from '../worter-import/imported-collection'
import { importedSources } from '../worter-import/sources'

type Row = Record<string, unknown>

/** The stored fields by name, through the rows and collapsibles that only lay them out. */
function storedFields(fields: Field[]): Field[] {
  return fields.flatMap((field) =>
    field.type === 'row' || field.type === 'collapsible' ? storedFields(field.fields) : [field],
  )
}

function namedField(name: string) {
  const field = storedFields(Sources.fields).find((entry) => 'name' in entry && entry.name === name)
  if (!field) throw new Error(`Missing field: ${name}`)
  return field
}

function accessArgs(role: 'admin' | 'editor' | null) {
  const user = role && { accountStatus: 'active', collection: 'users', id: 7, role }
  return { req: { user } as unknown as PayloadRequest } as never
}

const imported: Row = {
  attribution: 'Tatoeba contributors',
  importKey: 'tatoeba',
  license: 'CC BY 2.0 FR',
  name: 'Tatoeba',
  order: 1,
  url: 'https://tatoeba.org/',
}

type BeforeChange = NonNullable<NonNullable<typeof Sources.hooks>['beforeChange']>[number]

async function save(data: Row) {
  const originalDoc = { ...imported, id: 1, ...importFingerprintOf(importedSources, imported) }
  let result = data
  for (const hook of (Sources.hooks?.beforeChange ?? []) as BeforeChange[]) {
    result = (await hook({
      collection: Sources,
      context: {},
      data: result,
      operation: 'update',
      originalDoc,
      req: { context: {} } as PayloadRequest,
    } as unknown as Parameters<BeforeChange>[0])) as Row
  }
  return result
}

describe('sources collection (#97)', () => {
  test('holds the name, link, license and attribution, which editors can change, with drafts and versions', () => {
    expect(Sources.slug).toBe('sources')
    expect(Sources.versions).toMatchObject({ drafts: expect.anything() })
    expect(namedField('name')).toMatchObject({ required: true, type: 'text' })
    for (const name of ['url', 'license', 'attribution']) {
      const field = namedField(name) as { admin?: { description?: unknown; readOnly?: boolean }; required?: boolean }
      expect(field.required).not.toBe(true)
      expect(field.admin?.readOnly).not.toBe(true)
      expect(field.admin?.description).toEqual(expect.any(String))
    }
  })

  test('the link accepts only https: the sources page links to it', () => {
    const { validate } = namedField('url') as unknown as { validate: (value: unknown, options: unknown) => unknown }

    expect(validate('https://tatoeba.org/', {})).toBe(true)
    expect(validate(null, {})).toBe(true)
    expect(validate('javascript:alert(1)', {})).toEqual(expect.any(String))
  })

  test("the key is read-only: only the Wörter import writes it; the import's bookkeeping is there", async () => {
    const field = namedField('importKey')
    if (!('access' in field)) throw new Error('importKey needs access')
    expect(await field.access?.update?.(accessArgs('admin'))).toBe(false)
    expect(field).toMatchObject({ admin: { readOnly: true }, index: true, unique: true })
    for (const name of ['importFingerprint', 'edited', 'openImportConflict', 'archivedByImport']) {
      expect(namedField(name)).toMatchObject({ name })
    }
  })

  test('anyone reads active published sources; editors write drafts; only admins delete or archive', async () => {
    expect(await Sources.access?.read?.(accessArgs(null))).toEqual({
      and: [{ _status: { equals: 'published' } }, { lifecycleStatus: { equals: 'active' } }],
    })
    expect(await Sources.access?.update?.(accessArgs('editor'))).toBe(true)
    expect(await Sources.access?.delete?.(accessArgs('editor'))).toBe(false)
    expect(Sources.hooks?.beforeOperation).toContain(enforceEditorDrafts)
    const status = namedField('lifecycleStatus')
    if (!('access' in status)) throw new Error('lifecycleStatus needs access')
    expect(await status.access?.update?.(accessArgs('editor'))).toBe(false)
  })

  test('a save that changes an imported field marks the source edited', async () => {
    expect((await save({ name: 'Tatoeba' })).edited).toBe(false)
    expect((await save({ license: 'CC BY 4.0' })).edited).toBe(true)
  })
})
