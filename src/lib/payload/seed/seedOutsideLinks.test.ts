// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { seedFixtureWords } from './seedFixtureWords'
import { createFakePayload } from './test-support/fake-payload'

describe('seeding the outside link templates from the seed fixture', { timeout: 20_000 }, () => {
  test("fills the empty global with Wörter's 11 templates, DWDS first, and leaves an editor's list alone", async () => {
    const fake = createFakePayload()

    await seedFixtureWords(fake.payload)

    const templates = fake.global('outside-links')?.templates as { name: string; urlPattern: string }[]
    expect(templates).toHaveLength(11)
    expect(templates[0]).toMatchObject({ name: 'DWDS', urlPattern: 'https://www.dwds.de/wb/{w}' })
    expect(templates.map((template) => template.name)).toContain('YouGlish')

    const edited = { templates: [{ ...templates[0], note: 'Our own note' }] }
    fake.setGlobal('outside-links', edited)
    await seedFixtureWords(fake.payload)
    expect(fake.global('outside-links')).toEqual(edited)
  })
})
