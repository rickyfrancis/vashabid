import type { Field } from 'payload'
import { describe, expect, test } from 'vitest'

import { Words } from '../../../collections/Words'

function find(fields: Field[], name: string): Field | undefined {
  for (const field of fields) {
    if ('name' in field && field.name === name) return field
    if (field.type === 'tabs') {
      const nested = find(field.tabs.flatMap((tab) => tab.fields), name)
      if (nested) return nested
    }
    if (field.type === 'collapsible' || field.type === 'row') {
      const nested = find(field.fields, name)
      if (nested) return nested
    }
  }
  return undefined
}

const figureNames = [
  'frequency',
  'perMillion',
  'spokenPerMillion',
  'writtenPerMillion',
  'writtenRank',
  'registerFlag',
  'coverageSpoken',
  'coverageWritten',
  'coverageShareSpoken',
  'coverageShareWritten',
]

describe("words collection: a word's measured figures", () => {
  test('keeps the frequency, coverage and coverage shares in one read-only group', () => {
    const group = find(Words.fields, 'measures')
    if (group?.type !== 'group') throw new Error('measures must be a group')

    const names = group.fields.flatMap(function names(field): string[] {
      if ('name' in field) return [field.name]
      return 'fields' in field ? field.fields.flatMap(names) : []
    })
    expect(names).toEqual(expect.arrayContaining(figureNames))
    expect(names).toHaveLength(figureNames.length)
  })

  test('nobody but the Wörter import writes them', () => {
    const group = find(Words.fields, 'measures')
    if (group?.type !== 'group') throw new Error('measures must be a group')

    expect(group.admin).toMatchObject({ readOnly: true })
    expect(group.access?.create?.({} as never)).toBe(false)
    expect(group.access?.update?.({} as never)).toBe(false)
  })
})
