// @vitest-environment node
import type { FlattenedBlock, FlattenedField } from 'payload'
import { describe, expect, test } from 'vitest'

import { accountData, emptiedWithAccount } from './account-data'
import { accountFields, accountFieldsLeftOut } from './own-data'

/** Every path of a field that can point at `users`, however deep it is nested. */
function userPaths(fields: FlattenedField[], prefix = ''): string[] {
  return fields.flatMap((field) => {
    const path = `${prefix}${field.name}`
    if (field.type === 'relationship' || field.type === 'upload') {
      return [field.relationTo].flat().includes('users') ? [path] : []
    }
    if (field.type === 'blocks') {
      return [...field.blocks, ...(field.blockReferences ?? [])]
        .filter((block): block is FlattenedBlock => typeof block === 'object')
        .flatMap((block) => userPaths(block.flattenedFields, `${path}.${block.slug}.`))
    }
    return 'flattenedFields' in field ? userPaths(field.flattenedFields, `${path}.`) : []
  })
}

describe('what happens to each field that names a user when an account is deleted', () => {
  test('is decided for every such field of the Payload config', async () => {
    const config = await (await import('../../../payload.config')).default
    const configured = [...config.collections, ...config.globals].flatMap(({ flattenedFields, slug }) =>
      userPaths(flattenedFields).map((path) => `${slug}.${path}`),
    )
    const decided = [...accountData, ...emptiedWithAccount].map(({ collection, field }) => `${collection}.${field}`)

    // A new one belongs in `accountData` (deleted) or `emptiedWithAccount` (kept, without the user).
    expect(configured).toContain('review-logs.learner')
    expect(decided.sort()).toEqual(configured.sort())
    // It loads the whole config.
  }, 20_000)
})

test('the download says of every field of an account whether it is in it', async () => {
  const config = await (await import('../../../payload.config')).default
  const users = config.collections.find(({ slug }) => slug === 'users')

  expect([...accountFields, ...accountFieldsLeftOut].sort()).toEqual(users?.flattenedFields.map(({ name }) => name).sort())
})
