import type { CollectionConfig, Field } from 'payload'
import { describe, expect, test } from 'vitest'

import { withImportConflictAdmin } from '../../../collections/import-conflict-admin'
import { TopicTags } from '../../../collections/TopicTags'
import { Users } from '../../../collections/Users'
import { Words } from '../../../collections/Words'
import { createImportBookkeepingFields } from './fields'

const BANNER = '/src/components/admin/import-conflicts/conflict-banner#ImportConflictBanner'

function firstField(config: CollectionConfig): Field {
  return config.fields[0]
}

describe('the import conflict in the admin of every imported collection', () => {
  test.each([Words, TopicTags])('$slug: a banner above the fields, and the mark in the list', (collection) => {
    const [withAdmin] = withImportConflictAdmin([collection])

    expect(firstField(withAdmin)).toMatchObject({
      admin: { components: { Field: BANNER } },
      name: 'importConflict',
      type: 'ui',
    })
    expect(withAdmin.fields.slice(1)).toEqual(collection.fields)
    // Right after the title column, where a wide list never hides it.
    const [title, ...rest] = collection.admin?.defaultColumns ?? []
    expect(withAdmin.admin?.defaultColumns).toEqual([title, 'openImportConflict', ...rest])
  })

  test('a collection the import does not write is left as it is', () => {
    expect(withImportConflictAdmin([Users])).toEqual([Users])
  })

  test('the open conflict and edited flags show as marks in a list', () => {
    const fields = createImportBookkeepingFields()
    for (const name of ['edited', 'openImportConflict']) {
      expect(fields.find((field) => 'name' in field && field.name === name)).toMatchObject({
        admin: { components: { Cell: '/src/components/admin/import-conflicts/import-mark-cell#ImportMarkCell' } },
      })
    }
  })
})
