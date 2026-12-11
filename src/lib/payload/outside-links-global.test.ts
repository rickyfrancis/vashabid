import type { Field, PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { ImportRuns } from '../../../collections/ImportRuns'
import { OutsideLinks } from '../../../globals/OutsideLinks'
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

function templateField(name: string): Field {
  const templates = named(OutsideLinks.fields, 'templates')
  if (templates?.type !== 'array') throw new Error('templates must be an array')
  const field = named(templates.fields, name)
  if (!field) throw new Error(`No template field ${name}`)
  return field
}

const validatePattern = (value: null | string) => {
  const field = templateField('urlPattern')
  if (field.type !== 'text') throw new Error('urlPattern must be text')
  return (field.validate as (value: null | string, options: unknown) => string | true)(value, {})
}

describe('outside link templates global', () => {
  test('is an ordered list of templates: name, kind, URL pattern, license note, note, shown', () => {
    expect(OutsideLinks.slug).toBe('outside-links')
    const templates = named(OutsideLinks.fields, 'templates')
    if (templates?.type !== 'array') throw new Error('templates must be an array')
    expect(templates.fields.flatMap(function names(field): string[] {
      if ('name' in field) return [field.name]
      return 'fields' in field ? field.fields.flatMap(names) : []
    })).toEqual(['name', 'kind', 'urlPattern', 'licenseNote', 'note', 'shown'])
    expect(templateField('kind')).toMatchObject({
      options: [
        { value: 'dictionary' },
        { value: 'corpus' },
        { value: 'video' },
        { value: 'translation' },
        { value: 'audio' },
      ].map((option) => expect.objectContaining(option)),
      required: true,
    })
    expect(templateField('shown')).toMatchObject({ defaultValue: true, type: 'checkbox' })
  })

  test('everyone reads it; editors and admins edit it', () => {
    for (const role of [null, 'learner', 'editor', 'admin'] as const) {
      expect(OutsideLinks.access?.read?.({ req: request(role) } as never)).toBe(true)
    }
    expect(OutsideLinks.access?.update?.({ req: request(null) } as never)).toBe(false)
    expect(OutsideLinks.access?.update?.({ req: request('learner') } as never)).toBe(false)
    expect(OutsideLinks.access?.update?.({ req: request('editor') } as never)).toBe(true)
    expect(OutsideLinks.access?.update?.({ req: request('admin') } as never)).toBe(true)
  })

  test('a URL pattern must be https with exactly one {w}', () => {
    expect(validatePattern('https://www.dwds.de/wb/{w}')).toBe(true)
    expect(validatePattern('https://de.wikipedia.org/w/index.php?search=%22{w}%22&fulltext=1')).toBe(true)
    expect(validatePattern('http://www.dwds.de/wb/{w}')).toMatch(/https/)
    expect(validatePattern('javascript:alert("{w}")')).toMatch(/https/)
    expect(validatePattern('https://www.dwds.de/wb/')).toMatch(/\{w\}/)
    expect(validatePattern('https://www.dwds.de/{w}/{w}')).toMatch(/\{w\}/)
  })

  test('says in the admin that the Wörter import fills it only while it is empty', () => {
    expect(OutsideLinks.admin?.description).toMatch(/only while it is empty/)
  })

  test('import runs count it next to the collections', () => {
    const counts = named(ImportRuns.fields, 'counts')
    if (counts?.type !== 'array') throw new Error('counts must be an array')
    expect(named(counts.fields, 'collection')).toMatchObject({
      options: expect.arrayContaining(['outside-links']),
    })
  })
})
