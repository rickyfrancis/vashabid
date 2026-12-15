import type { Field } from 'payload'
import { describe, expect, test } from 'vitest'

import { GrammarExercises } from '../../../collections/GrammarExercises'
import { GrammarTopics } from '../../../collections/GrammarTopics'

/** The fields beside each other, through the tabs, rows and collapsibles that only lay them out. */
function storedFields(fields: Field[]): Field[] {
  return fields.flatMap((field) => {
    if (field.type === 'tabs') return storedFields(field.tabs.flatMap((tab) => tab.fields))
    return field.type === 'row' || field.type === 'collapsible' ? storedFields(field.fields) : [field]
  })
}

function named(fields: Field[], name: string): Field {
  const field = storedFields(fields).find((entry) => 'name' in entry && entry.name === name)
  if (!field) throw new Error(`Missing field: ${name}`)
  return field
}

function fieldsIn(fields: Field[], name: string): Field[] {
  const field = named(fields, name)
  if (field.type !== 'group' && field.type !== 'array') throw new Error(`${name} holds no fields`)
  return field.fields
}

const explanationFields = fieldsIn(fieldsIn(GrammarTopics.fields, 'english'), 'explanations')

describe.each([
  ['an explanation', explanationFields, ['sourceTitle', 'sourceUrl', 'sourceLicense']],
  ['an exercise', GrammarExercises.fields, ['sourceAuthor', 'sourceUrl', 'sourceLicense']],
] as const)('the credit of %s (#97)', (_what, fields, names) => {
  test('is optional text editors can change', () => {
    for (const name of names) {
      const field = named([...fields], name) as Extract<Field, { type: 'text' }>
      expect(field.type).toBe('text')
      expect(field.required).not.toBe(true)
      expect(field.admin?.readOnly).not.toBe(true)
      expect(field.admin?.description).toEqual(expect.any(String))
    }
  })

  test('links only to https', () => {
    const { validate } = named([...fields], 'sourceUrl') as unknown as { validate: (value: unknown, options: unknown) => unknown }

    expect(validate(null, {})).toBe(true)
    expect(validate('https://apps.zum.de/apps/31417', {})).toBe(true)
    expect(validate('javascript:alert(1)', {})).toEqual(expect.any(String))
  })
})
