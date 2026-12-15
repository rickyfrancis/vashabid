import type { Source } from '@payload-types'
import { describe, expect, test } from 'vitest'

import { SourceService } from './service'

const source = (overrides: Partial<Source>): Source =>
  ({
    _status: 'published',
    attribution: 'Tatoeba contributors',
    id: 1,
    importKey: 'tatoeba',
    license: 'CC BY 2.0 FR',
    lifecycleStatus: 'active',
    name: 'Tatoeba',
    order: 7,
    url: 'https://tatoeba.org/',
    ...overrides,
  }) as Source

const pageOf = (...sources: Source[]) => new SourceService({ findPublished: async () => sources }).getPage()

describe('the sources page', () => {
  test('lists every source in order, each with its name, link, license and attribution', async () => {
    const page = await pageOf(source({}), source({ id: 2, importKey: 'ding', name: 'Ding', order: 6 }))

    expect(page.sources).toEqual([
      expect.objectContaining({ id: 2, key: 'ding', name: 'Ding' }),
      {
        attribution: 'Tatoeba contributors',
        id: 1,
        key: 'tatoeba',
        license: 'CC BY 2.0 FR',
        name: 'Tatoeba',
        url: 'https://tatoeba.org/',
      },
    ])
  })

  test('a source an editor added, without an order, comes last; one without details is still named', async () => {
    const added = source({ attribution: ' ', id: 3, importKey: null, license: null, name: 'A book', order: null, url: null })
    const page = await pageOf(added, source({}))

    expect(page.sources.at(-1)).toEqual({
      attribution: null,
      id: 3,
      key: null,
      license: null,
      name: 'A book',
      url: null,
    })
  })

  test('links only to https', async () => {
    expect((await pageOf(source({ url: 'javascript:alert(1)' }))).sources[0].url).toBeNull()
  })
})
