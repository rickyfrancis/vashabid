import type { Field, PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { CefrMilestones } from '../../../globals/CefrMilestones'
import { ImportRuns } from '../../../collections/ImportRuns'
import type { UserRole } from './access'

function request(role: null | UserRole): PayloadRequest {
  return {
    user: role ? { accountStatus: 'active', collection: 'users', id: 1, role } : null,
  } as PayloadRequest
}

function named(fields: Field[], name: string): Field | undefined {
  for (const field of fields) {
    if ('name' in field && field.name === name) return field
    if ('fields' in field && !('name' in field)) {
      const nested = named(field.fields, name)
      if (nested) return nested
    }
  }
  return undefined
}

describe('CEFR milestones global', () => {
  test('lists per CEFR level the batch at which it is reached, with its share and counts', () => {
    expect(CefrMilestones.slug).toBe('cefr-milestones')
    const milestones = named(CefrMilestones.fields, 'milestones')
    if (milestones?.type !== 'array') throw new Error('milestones must be an array')
    expect(milestones.fields.map((field) => ('name' in field ? field.name : null))).toEqual([
      'cefrLevel',
      'batch',
      'ratedWords',
      'learntWords',
      'share',
    ])
    expect(named(CefrMilestones.fields, 'importFingerprint')).toBeDefined()
    expect(named(CefrMilestones.fields, 'openImportConflict')).toBeDefined()
    // Its open import conflict above the milestones, with the conflict actions (#19).
    expect(CefrMilestones.fields[0]).toMatchObject({
      admin: {
        components: {
          Field: {
            path: '/src/components/admin/import-conflicts/conflict-banner#ImportConflictBanner',
            serverProps: { global: 'cefr-milestones' },
          },
        },
      },
      type: 'ui',
    })
  })

  test('the figures are read-only: anyone reads them, nobody but the Wörter import writes them', () => {
    const milestones = named(CefrMilestones.fields, 'milestones')
    expect(milestones?.admin).toMatchObject({ readOnly: true })
    for (const role of [null, 'learner', 'editor', 'admin'] as const) {
      expect(CefrMilestones.access?.read?.({ req: request(role) } as never)).toBe(true)
      expect(CefrMilestones.access?.update?.({ req: request(role) } as never)).toBe(false)
    }
  })

  test('import runs count it next to the collections', () => {
    const counts = named(ImportRuns.fields, 'counts')
    if (counts?.type !== 'array') throw new Error('counts must be an array')
    const collection = named(counts.fields, 'collection')
    expect(collection).toMatchObject({
      options: expect.arrayContaining(['words', 'batches', 'cefr-milestones']),
    })
  })
})
