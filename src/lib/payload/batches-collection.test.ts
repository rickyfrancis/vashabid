import type { Field, PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { Batches } from '../../../collections/Batches'
import type { UserRole } from './access'

function request(role: null | UserRole): PayloadRequest {
  return {
    user: role ? { accountStatus: 'active', collection: 'users', id: 1, role } : null,
  } as PayloadRequest
}

function dataFields(fields: Field[]): Field[] {
  return fields.flatMap((field) => {
    if ('fields' in field && !('name' in field)) return dataFields(field.fields)
    return 'name' in field ? [field] : []
  })
}

function named(name: string): Field {
  const field = dataFields(Batches.fields).find((entry) => 'name' in entry && entry.name === name)
  if (!field) throw new Error(`No field ${name}`)
  return field
}

describe('batches collection', () => {
  test("holds Wörter's coverage figures per batch, keyed by the batch number", () => {
    expect(Batches.slug).toBe('batches')
    expect(dataFields(Batches.fields).map((field) => ('name' in field ? field.name : ''))).toEqual(
      expect.arrayContaining([
        'batch',
        'words',
        'coverageSpoken',
        'gainSpoken',
        'coverageWritten',
        'gainWritten',
        'importKey',
        'lifecycleStatus',
        'importFingerprint',
        'edited',
      ]),
    )
    expect(Batches.defaultSort).toBe('batch')
  })

  test('the measured figures are read-only: nobody writes a batch except the Wörter import', () => {
    for (const role of [null, 'learner', 'editor', 'admin'] as const) {
      const req = request(role)
      expect(Batches.access?.create?.({ req } as never)).toBe(false)
      expect(Batches.access?.update?.({ req } as never)).toBe(false)
      expect(Batches.access?.delete?.({ req } as never)).toBe(false)
    }
    for (const name of ['batch', 'words', 'coverageSpoken', 'gainSpoken', 'coverageWritten', 'gainWritten']) {
      expect(named(name).admin).toMatchObject({ readOnly: true })
    }
  })

  test('the public reads active batches only; editors read every batch', () => {
    expect(Batches.access?.read?.({ req: request(null) } as never)).toEqual({
      lifecycleStatus: { equals: 'active' },
    })
    expect(Batches.access?.read?.({ req: request('learner') } as never)).toEqual({
      lifecycleStatus: { equals: 'active' },
    })
    expect(Batches.access?.read?.({ req: request('editor') } as never)).toBe(true)
  })

  test('keeps a version row for each change the import makes', () => {
    expect(Batches.versions).toMatchObject({ drafts: false })
  })
})
