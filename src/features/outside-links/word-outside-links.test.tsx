import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test } from 'vitest'

import enMessages from '../../../messages/en.json'
import { render, screen, within } from '@/test/render'
import type { OutsideLinkGroup } from './fill'
import { WordOutsideLinks } from './word-outside-links'

const groups: OutsideLinkGroup[] = [
  {
    kind: 'dictionary',
    links: [
      {
        licenseNote: 'Not open (free to view)',
        name: 'DWDS',
        note: 'Definitions, collocations, corpus examples.',
        url: 'https://www.dwds.de/wb/h%C3%B6ren',
      },
    ],
  },
  {
    kind: 'video',
    links: [{ licenseNote: null, name: 'YouGlish', note: null, url: 'https://youglish.com/pronounce/h%C3%B6ren/german' }],
  },
]

function renderLinks(linkGroups: OutsideLinkGroup[] = groups) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
      <WordOutsideLinks groups={linkGroups} />
    </NextIntlClientProvider>,
  )
}

describe("a word's outside links", () => {
  test('lists them under "Look further", grouped by kind, each opening the right page in a new tab', () => {
    renderLinks()

    const section = screen.getByRole('region', { name: 'Look further' })
    const dictionaries = within(section).getByRole('list', { name: 'Dictionaries' })
    const dwds = within(dictionaries).getByRole('link', { name: /DWDS/ })
    expect(dwds).toHaveAttribute('href', 'https://www.dwds.de/wb/h%C3%B6ren')
    expect(dwds).toHaveAttribute('target', '_blank')
    expect(dwds).toHaveAttribute('rel', 'noopener noreferrer')
    expect(within(dictionaries).getByText('Definitions, collocations, corpus examples.')).toBeInTheDocument()
    expect(within(dictionaries).getByText(/Not open \(free to view\)/)).toBeInTheDocument()

    const videos = within(section).getByRole('list', { name: 'Video' })
    expect(within(videos).getByRole('link', { name: /YouGlish/ })).toHaveAttribute(
      'href',
      'https://youglish.com/pronounce/h%C3%B6ren/german',
    )
  })

  test('shows nothing when there are no links', () => {
    const { container } = renderLinks([])

    expect(container).toBeEmptyDOMElement()
  })
})
