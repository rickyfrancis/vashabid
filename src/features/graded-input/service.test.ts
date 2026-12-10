import type { GradedInputLink } from '@payload-types'
import { describe, expect, test } from 'vitest'

import { GradedInputService } from './service'

let nextID = 1
function link(overrides: Partial<GradedInputLink>): GradedInputLink {
  return {
    _status: 'published',
    account: 'none',
    batches: { from: 1, until: 15 },
    cefr: { max: 'A1', min: 'A1' },
    createdAt: '2026-01-01T00:00:00.000Z',
    description: 'A source.',
    free: true,
    id: nextID++,
    kinds: ['video'],
    levelBy: 'publisher',
    licenseNote: '© The publisher.',
    lifecycleStatus: 'active',
    maintained: 'active',
    name: 'A source',
    publisher: 'A publisher',
    transcript: 'full',
    updatedAt: '2026-01-01T00:00:00.000Z',
    url: 'https://example.org',
    ...overrides,
  }
}

const nicosWeg = link({
  account: 'optional',
  batches: { from: 1, until: 15 },
  description: 'Video course for beginners.',
  kinds: ['video', 'text'],
  licenseNote: '© Deutsche Welle.',
  maintained: 'complete',
  name: 'Nicos Weg A1',
  order: 0,
  publisher: 'Deutsche Welle',
  termsUrl: 'https://learngerman.dw.com/en/legal-notice/a-57667099',
  url: 'https://learngerman.dw.com/en/nicos-weg/c-36519789',
})
const easyGermanC1 = link({
  batches: { from: 30, until: null },
  cefr: { max: 'C2', min: 'C1' },
  levelBy: 'estimate',
  name: 'Easy German: C1',
  order: 22,
  termsUrl: null,
  transcript: 'subtitles',
})

describe('the graded-input page', () => {
  test("lists the links in Wörter's order, each with the batch it fits from (and until), kind, CEFR range and license note", async () => {
    const page = await new GradedInputService({ findPublished: async () => [easyGermanC1, nicosWeg] }).getPage()

    expect(page.links.map((entry) => entry.name)).toEqual(['Nicos Weg A1', 'Easy German: C1'])
    expect(page.links[0]).toEqual({
      account: 'optional',
      cefr: { estimated: false, max: 'A1', min: 'A1' },
      complete: true,
      description: 'Video course for beginners.',
      free: true,
      fromBatch: 1,
      id: nicosWeg.id,
      kinds: ['video', 'text'],
      licenseNote: '© Deutsche Welle.',
      name: 'Nicos Weg A1',
      publisher: 'Deutsche Welle',
      termsUrl: 'https://learngerman.dw.com/en/legal-notice/a-57667099',
      transcript: 'full',
      untilBatch: 15,
      url: 'https://learngerman.dw.com/en/nicos-weg/c-36519789',
    })
    expect(page.links[1]).toMatchObject({
      cefr: { estimated: true, max: 'C2', min: 'C1' },
      complete: false,
      termsUrl: null,
      untilBatch: null,
    })
  })

  test('a link that is no web link is left out: the page never renders it', async () => {
    const page = await new GradedInputService({
      findPublished: async () => [nicosWeg, link({ name: 'Broken', url: 'javascript:alert(1)' })],
    }).getPage()

    expect(page.links.map((entry) => entry.name)).toEqual(['Nicos Weg A1'])
  })
})
