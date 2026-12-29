import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import fixtureSources from '@/lib/worter-import/fixture/sources.json'
import { render, screen, within } from '@/test/render'
import { SourcesPageContent } from './sources-page-content'
import type { SourceViewModel } from './types'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => <a {...props}>{children}</a>,
  usePathname: () => '/sources',
  useRouter: () => ({ replace: vi.fn() }),
}))

const tatoebaAudio: SourceViewModel = {
  attribution: 'The speaker named next to each recording',
  id: 8,
  key: 'tatoeba-audio-sentences-with-audio-export',
  license: 'Per recording: CC BY 4.0 or CC BY-NC 4.0. Recordings with no license are not linked',
  name: 'Tatoeba audio (sentences_with_audio export)',
  url: 'https://tatoeba.org/en/downloads',
}
const unknown: SourceViewModel = {
  attribution: 'A new project',
  id: 99,
  key: 'a-source-of-a-later-version',
  license: '© The project',
  name: 'A source of a later version',
  url: null,
}

function renderPage(sources: SourceViewModel[], locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <SourcesPageContent page={{ sources }} />
    </NextIntlClientProvider>,
  )
}

describe('SourcesPageContent', () => {
  test('credits a source: its linked name, what Vashabid uses it for, its license with its deeds, its attribution', () => {
    renderPage([tatoebaAudio])

    const item = screen.getByRole('listitem')
    expect(
      within(within(item).getByRole('heading', { level: 2 })).getByRole('link', {
        name: 'Tatoeba audio (sentences_with_audio export) (opens in a new tab)',
      }),
    ).toHaveAttribute('href', 'https://tatoeba.org/en/downloads')
    expect(item).toHaveTextContent('Vashabid only links to them and stores no audio.')
    expect(item).toHaveTextContent('Recordings with no license are not linked')
    expect(within(item).getByRole('link', { name: 'CC BY-NC 4.0 (opens in a new tab)' })).toHaveAttribute(
      'href',
      'https://creativecommons.org/licenses/by-nc/4.0/',
    )
    expect(item).toHaveTextContent('The speaker named next to each recording')
  })

  test('says that the content was adapted', () => {
    renderPage([tatoebaAudio])
    expect(screen.getByText(/The content was adapted/)).toBeInTheDocument()
  })

  test('a source nobody has described yet has a general description, and one without a link is plain text', () => {
    renderPage([unknown])

    const item = screen.getByRole('listitem')
    expect(item).toHaveTextContent('One of the sources behind Vashabid’s German content.')
    expect(item).toHaveTextContent('© The project')
    expect(within(item).queryByRole('link')).not.toBeInTheDocument()
  })

  test('leaves out what is not known, and says so when there is no source at all', () => {
    const { unmount } = renderPage([{ ...unknown, attribution: null, license: null }])
    expect(screen.getByRole('listitem')).not.toHaveTextContent(/License|Credit/)
    unmount()

    renderPage([])
    expect(screen.getByText('No sources are published yet.')).toBeInTheDocument()
  })

  test("is in Bangla in the Bangla UI; the source's own words keep their language", () => {
    renderPage([tatoebaAudio], 'bn')

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('উৎস ও লাইসেন্স')
    const item = screen.getByRole('listitem')
    expect(item).toHaveTextContent('লাইসেন্স')
    expect(item).not.toHaveTextContent('Vashabid only links')
    expect(within(item).getByText('The speaker named next to each recording')).toHaveAttribute('lang', 'en')
  })
})

describe('the list of towns on the sources page (#257)', () => {
  test.each([
    ['en', 'The towns of Germany', /find the town you are in/, /some were given their German names/],
    ['bn', 'জার্মানির শহর', /আপনি কোন শহরে আছেন/, /জার্মান নাম/],
  ] as const)('is credited with its link and licence, also where there is no other source (%s)', (locale, title, use, adapted) => {
    renderPage([], locale)
    const part = screen.getByRole('region', { name: title })
    expect(within(part).getByRole('link', { name: /^GeoNames/ })).toHaveAttribute('href', 'https://www.geonames.org/')
    expect(within(part).getByRole('link', { name: /^CC BY 4\.0/ })).toHaveAttribute('href', 'https://creativecommons.org/licenses/by/4.0/')
    expect(part).toHaveTextContent(use)
    expect(part).toHaveTextContent(adapted)
  })
})

describe.each([
  ['English', enMessages],
  ['Bangla', bnMessages],
])('the descriptions in %s', (_language, messages) => {
  test("describe every source Wörter has today, and none it doesn't", () => {
    expect(Object.keys(messages.Sources.uses).sort()).toEqual(fixtureSources.map((source) => source.importKey).sort())
  })

  test("name no table or file of Wörter's", () => {
    expect(JSON.stringify(messages.Sources)).not.toMatch(/[a-z]_[a-z]|\b(?:examples|words|phrases)\.[a-z]|build\//)
  })
})
