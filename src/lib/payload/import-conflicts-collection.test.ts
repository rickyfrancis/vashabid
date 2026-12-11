import type { Field, PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { ImportConflicts, importConflictStatuses } from '../../../collections/ImportConflicts'
import type { UserRole } from './access'

function request(role: null | UserRole): PayloadRequest {
  return {
    user: role ? { accountStatus: 'active', collection: 'users', id: 1, role } : null,
  } as PayloadRequest
}

function field(name: string): Field {
  const found = ImportConflicts.fields.find((entry) => 'name' in entry && entry.name === name)
  if (!found) throw new Error(`Missing field: ${name}`)
  return found
}

describe('import conflicts collection', () => {
  test('keeps per document the incoming values and fingerprint the conflict actions need', () => {
    expect(ImportConflicts.slug).toBe('import-conflicts')
    expect(ImportConflicts.fields.map((entry) => ('name' in entry ? entry.name : null))).toEqual([
      'title',
      'status',
      'collection',
      'importKey',
      'document',
      'incomingValues',
      'incomingFingerprint',
      'worterVersion',
      'resolvedBy',
      'resolvedAt',
    ])
    expect(field('document')).toMatchObject({ relationTo: expect.arrayContaining(['words']), required: true, type: 'relationship' })
    expect(field('incomingValues')).toMatchObject({ required: true, type: 'json' })
    expect(field('incomingFingerprint')).toMatchObject({ required: true, type: 'text' })
    expect(field('importKey')).toMatchObject({ index: true })
  })

  test('records who resolved it and when, read-only', () => {
    expect(field('resolvedBy')).toMatchObject({ admin: { readOnly: true }, relationTo: 'users', type: 'relationship' })
    expect(field('resolvedAt')).toMatchObject({ admin: { readOnly: true }, type: 'date' })
  })

  test('is open until a conflict action or a later import closes it', () => {
    expect(importConflictStatuses).toEqual(['open', 'taken', 'kept', 'withdrawn'])
    expect(field('status')).toMatchObject({ defaultValue: 'open', index: true, required: true })
  })

  test('is read by admins and editors and written only by the import', async () => {
    for (const role of ['admin', 'editor', 'learner', null] as const) {
      const args = { req: request(role) }
      expect(await ImportConflicts.access?.create?.(args)).toBe(false)
      expect(await ImportConflicts.access?.update?.(args)).toBe(false)
      expect(await ImportConflicts.access?.delete?.(args)).toBe(false)
    }
    expect(await ImportConflicts.access?.read?.({ req: request('editor') })).toBe(true)
    expect(await ImportConflicts.access?.read?.({ req: request('learner') })).toBe(false)
    expect(ImportConflicts.admin).toMatchObject({ group: 'Wörter import', useAsTitle: 'title' })
  })
})
