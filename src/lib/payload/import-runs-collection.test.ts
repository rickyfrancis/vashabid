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
      'prepareDurationMs',
      'bundleDurationMs',
      'status',
      'error',
      'subset',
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
      'durationMs',
    ])
  })

  test('shows how long preparing the bundle and writing or reading it took, in milliseconds', () => {
    const field = (name: string) => ImportRuns.fields.find((candidate) => 'name' in candidate && candidate.name === name)
    expect(field('prepareDurationMs')).toMatchObject({ type: 'number', label: 'Prepare (ms)', min: 0 })
    expect(field('bundleDurationMs')).toMatchObject({ type: 'number', label: 'Bundle files (ms)', min: 0 })
    expect(field('durationMs')).toMatchObject({ type: 'number', label: 'Load (ms)' })
  })

  test('shows how long each collection took to load, in milliseconds', () => {
    const counts = ImportRuns.fields.find((field) => 'name' in field && field.name === 'counts')
    if (counts?.type !== 'array') throw new Error('counts must be an array')
    const duration = counts.fields.find((field) => 'name' in field && field.name === 'durationMs')
    expect(duration).toMatchObject({ type: 'number', label: 'Duration (ms)', min: 0 })
  })

  /** A run list's entry, as its JSON schema (the generated types) describes it. */
  function listEntry(name: string) {
    const field = ImportRuns.fields.find((candidate) => 'name' in candidate && candidate.name === name)
    if (field?.type !== 'json') throw new Error(`${name} must be one JSON list`)
    const schema = field.typescriptSchema?.[0]?.({ jsonSchema: {} })
    return schema?.items as { properties: Record<string, unknown>; required: string[] }
  }

  test('lists every import conflict with its document and the conflict, as one JSON list that saves at any size', () => {
    const entry = listEntry('conflicts')
    expect(Object.keys(entry.properties).sort()).toEqual(
      ['collection', 'conflict', 'document', 'importKey', 'title'],
    )
    expect(entry.properties.collection).toMatchObject({ enum: expect.arrayContaining(['words']) })
  })

  test('lists the archived documents with their document, marking the edited ones, as one JSON list', () => {
    const entry = listEntry('archived')
    expect(Object.keys(entry.properties).sort()).toEqual(
      ['collection', 'document', 'edited', 'importKey', 'title'],
    )
    expect(entry.required).toContain('edited')
  })

  test('lists what did not come in cleanly (explanations that did not convert, seed scenario links with no match), as one JSON list', () => {
    const entry = listEntry('warnings') as unknown as {
      properties: Record<string, { enum?: string[]; properties?: Record<string, { enum?: string[] }> }>
    }
    expect(Object.keys(entry.properties).sort()).toEqual(['document', 'kind', 'message', 'title'])
    expect(entry.properties.kind.enum).toEqual(['explanation', 'scenario-link'])
    expect(entry.properties.document.properties?.relationTo.enum).toEqual(['grammar-topics', 'scenarios'])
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
