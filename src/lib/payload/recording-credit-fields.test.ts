import type { CollectionConfig, Field } from 'payload'
import { describe, expect, test } from 'vitest'

import { Examples } from '../../../collections/Examples'
import { ReadingPool } from '../../../collections/ReadingPool'

/** A collection's stored fields by name, through the rows and collapsibles that only lay them out. */
function storedFields(fields: Field[]): Field[] {
  return fields.flatMap((field) =>
    field.type === 'row' || field.type === 'collapsible' ? storedFields(field.fields) : [field],
  )
}

function textField(collection: CollectionConfig, name: string): Extract<Field, { type: 'text' }> {
  const field = storedFields(collection.fields).find((entry) => 'name' in entry && entry.name === name)
  if (field?.type !== 'text') throw new Error(`${collection.slug} has no text field ${name}`)
  return field
}

describe.each([Examples, ReadingPool])('$slug: the credit of a recording (#54)', (collection) => {
  test('the speaker, the license and the attribution link are optional fields editors can change', () => {
    for (const name of ['recordingSpeaker', 'recordingLicense', 'recordingAttributionUrl']) {
      const field = textField(collection, name)
      expect(field.required).not.toBe(true)
      expect(field.admin?.readOnly).not.toBe(true)
      expect(field.admin?.description).toEqual(expect.any(String))
    }
  })

  test('the attribution link accepts only https', () => {
    const validate = textField(collection, 'recordingAttributionUrl').validate as (
      value: null | string,
      options: unknown,
    ) => string | true

    expect(validate(null, {})).toBe(true)
    expect(validate('https://tatoeba.org/en/user/profile/gretelen', {})).toBe(true)
    expect(validate('javascript:alert(1)', {})).toEqual(expect.any(String))
    expect(validate('http://tatoeba.org/en/user/profile/gretelen', {})).toEqual(expect.any(String))
  })
})
