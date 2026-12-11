import type { Field, Tab } from 'payload'
import { describe, expect, test } from 'vitest'

import { Words } from '../../../collections/Words'

function identityTab(): Tab {
  const field = Words.fields.find((candidate) => candidate.type === 'tabs')
  if (field?.type !== 'tabs') throw new Error('Words has no tabs')
  const tab = field.tabs.find((candidate) => candidate.label === 'German identity')
  if (!tab) throw new Error('No German identity tab')
  return tab
}

function collapsible(label: string): Extract<Field, { type: 'collapsible' }> {
  const field = identityTab().fields.find(
    (candidate) => candidate.type === 'collapsible' && candidate.label === label,
  )
  if (field?.type !== 'collapsible') throw new Error(`No ${label} collapsible`)
  return field
}

function textField(name: string): Extract<Field, { type: 'text' }> {
  const field = collapsible('Pronunciation and DWDS').fields.find(
    (candidate) => 'name' in candidate && candidate.name === name,
  )
  if (field?.type !== 'text') throw new Error(`${name} must be a text field`)
  return field
}

const validate = (name: string, value: null | string) =>
  (textField(name).validate as (value: null | string, options: unknown) => string | true)(value, {})

describe("words collection: a word's pronunciation and DWDS link (#28)", () => {
  test('keeps IPA, hyphenation, the pronunciation recording and the DWDS link together, as top-level word fields', () => {
    expect(
      collapsible('Pronunciation and DWDS').fields.map((field) => ('name' in field ? field.name : field.type)),
    ).toEqual(['ipa', 'hyphenation', 'recordingUrl', 'dwdsUrl'])
    // Only one IPA field: the editor's field is the imported one.
    const names = JSON.stringify(Words.fields).match(/"name":"ipa"/g)
    expect(names).toHaveLength(1)
  })

  test('the recording and DWDS links accept only https', () => {
    for (const name of ['recordingUrl', 'dwdsUrl']) {
      expect(validate(name, null)).toBe(true)
      expect(validate(name, '')).toBe(true)
      expect(validate(name, 'https://upload.wikimedia.org/De-schön.ogg.mp3')).toBe(true)
      expect(validate(name, 'http://upload.wikimedia.org/De-schön.ogg.mp3')).toEqual(expect.any(String))
      expect(validate(name, 'javascript:alert(1)')).toEqual(expect.any(String))
      expect(validate(name, 'De-schön.ogg')).toEqual(expect.any(String))
    }
  })
})
