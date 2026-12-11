import { describe, expect, test, vi } from 'vitest'

import { OutsideLinkTemplateRepository } from './repository'
import { OutsideLinkService } from './service'

type StoredTemplates = Awaited<ReturnType<OutsideLinkTemplateRepository['findTemplates']>>

const repositoryWith = (templates: StoredTemplates) => ({ findTemplates: async () => templates })

describe('OutsideLinkService', () => {
  test("fills the stored templates for a word, as editors left them", async () => {
    const service = new OutsideLinkService(
      repositoryWith([
        {
          id: 'a',
          kind: 'dictionary',
          licenseNote: ' Not open (free to view) ',
          name: ' DWDS ',
          note: '',
          shown: true,
          urlPattern: 'https://www.dwds.de/wb/{w}',
        },
        { id: 'b', kind: 'video', licenseNote: null, name: 'YouGlish', note: null, shown: null, urlPattern: 'https://youglish.com/pronounce/{w}/german' },
        { id: 'c', kind: 'audio', licenseNote: null, name: 'Forvo', note: null, shown: false, urlPattern: 'https://forvo.com/word/{w}/#de' },
      ]),
    )

    expect(await service.forWord({ dwdsUrl: 'https://www.dwds.de/wb/h%C3%B6ren', lemma: 'hören' })).toEqual([
      {
        kind: 'dictionary',
        links: [
          { licenseNote: 'Not open (free to view)', name: 'DWDS', note: null, url: 'https://www.dwds.de/wb/h%C3%B6ren' },
        ],
      },
      {
        kind: 'video',
        links: [{ licenseNote: null, name: 'YouGlish', note: null, url: 'https://youglish.com/pronounce/h%C3%B6ren/german' }],
      },
    ])
  })

  test('lists nothing before the templates are filled', async () => {
    expect(await new OutsideLinkService(repositoryWith([])).forWord({ dwdsUrl: null, lemma: 'hören' })).toEqual([])
  })
})

describe('OutsideLinkTemplateRepository', () => {
  test('reads the global as a visitor: access applies', async () => {
    const findGlobal = vi.fn(async () => ({ id: 1, templates: [{ id: 'a', name: 'DWDS' }] }))

    const templates = await new OutsideLinkTemplateRepository(async () => ({ findGlobal }) as never).findTemplates()

    expect(templates).toEqual([{ id: 'a', name: 'DWDS' }])
    expect(findGlobal).toHaveBeenCalledWith(expect.objectContaining({ overrideAccess: false, slug: 'outside-links' }))
  })
})
