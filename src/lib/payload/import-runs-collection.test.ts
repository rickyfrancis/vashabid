import type { Field, PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { ImportRuns } from '../../../collections/ImportRuns'
import type { UserRole } from './access'

function request(role: null | UserRole): PayloadRequest {
  return {
    user: role
      ? { accountStatus: 'active', collection: 'users', id: 1, role }
      : null,
  } as PayloadRequest
}

function fieldNames(fields: Field[]): string[] {
  return fields.flatMap((field) => ('name' in field ? [field.name] : []))
}

describe('import runs collection', () => {
  test('records the Wörter version, the times and the counts per collection', () => {
    expect(ImportRuns.slug).toBe('import-runs')
    expect(fieldNames(ImportRuns.fields)).toEqual([
      'worterVersion',
      'sourceSha256',
      'startedAt',
      'finishedAt',
      'durationMs',
      'counts',
      'conflicts',
      'archived',
      'warnings',
    ])

    const counts = ImportRuns.fields.find(
      (field) => 'name' in field && field.name === 'counts',
    )
    if (counts?.type !== 'array') throw new Error('counts must be an array')
    // Ready for the update rules of #18: created, updated, archived,
    // untouched and conflicts, against the rows in the bundle.
    expect(fieldNames(counts.fields)).toEqual([
      'collection',
      'inBundle',
      'loaded',
      'created',
      'updated',
      'archived',
      'untouched',
      'conflicts',
    ])
  })

  test('lists every import conflict with a link to its document and to the conflict', () => {
    const conflicts = ImportRuns.fields.find(
      (field) => 'name' in field && field.name === 'conflicts',
    )
    if (conflicts?.type !== 'array') throw new Error('conflicts must be an array')
    expect(fieldNames(conflicts.fields)).toEqual([
      'title',
      'collection',
      'importKey',
      'document',
      'conflict',
    ])
    expect(conflicts.fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'document', relationTo: expect.arrayContaining(['words']), type: 'relationship' }),
        expect.objectContaining({ name: 'conflict', relationTo: 'import-conflicts', type: 'relationship' }),
      ]),
    )
  })

  test('lists the archived documents with a link, marking the edited ones', () => {
    const archived = ImportRuns.fields.find(
      (field) => 'name' in field && field.name === 'archived',
    )
    if (archived?.type !== 'array') throw new Error('archived must be an array')
    expect(fieldNames(archived.fields)).toEqual([
      'title',
      'collection',
      'importKey',
      'document',
      'edited',
    ])
    expect(archived.fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'document', relationTo: expect.arrayContaining(['words']), type: 'relationship' }),
        expect.objectContaining({ name: 'edited', type: 'checkbox' }),
      ]),
    )
  })

  test('lists what did not come in cleanly: explanations that did not convert, seed scenario links with no match', () => {
    const warnings = ImportRuns.fields.find(
      (field) => 'name' in field && field.name === 'warnings',
    )
    if (warnings?.type !== 'array') throw new Error('warnings must be an array')
    expect(fieldNames(warnings.fields)).toEqual(['kind', 'title', 'document', 'message'])
    expect(warnings.fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'kind',
          options: [
            { label: 'Grammar explanation', value: 'explanation' },
            { label: 'Seed scenario link', value: 'scenario-link' },
          ],
          type: 'select',
        }),
        expect.objectContaining({
          name: 'document',
          relationTo: ['grammar-topics', 'scenarios'],
          type: 'relationship',
        }),
      ]),
    )
  })

  test('is read-only in the admin for everyone: only the import writes it', async () => {
    for (const role of ['admin', 'editor', 'learner', null] as const) {
      const args = { req: request(role) }
      expect(await ImportRuns.access?.create?.(args)).toBe(false)
      expect(await ImportRuns.access?.update?.(args)).toBe(false)
      expect(await ImportRuns.access?.delete?.(args)).toBe(false)
    }
    expect(await ImportRuns.access?.read?.({ req: request('admin') })).toBe(true)
    expect(await ImportRuns.access?.read?.({ req: request('editor') })).toBe(true)
    expect(await ImportRuns.access?.read?.({ req: request('learner') })).toBe(false)
    expect(await ImportRuns.access?.read?.({ req: request(null) })).toBe(false)
  })

  test('keeps no versions: a run is a record, not edited content', () => {
    expect(ImportRuns.versions).toBeUndefined()
  })
})
