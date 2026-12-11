import { NextIntlClientProvider } from 'next-intl'
import type { ReactNode } from 'react'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { render, screen, within } from '@/test/render'
import { FalseFriendsLink, FalseFriendsPageContent } from './false-friends-page-content'
import type { FalseFriendsPageViewModel } from './types'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

function renderIn(children: ReactNode, locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      {children}
    </NextIntlClientProvider>,
  )
}

const page: FalseFriendsPageViewModel = {
  falseFriends: [
    { englishWordGerman: null, example: null, german: 'Advokat', id: 3, means: 'attorney; lawyer', notMeans: 'advocate', wordSlug: null },
    {
      englishWordGerman: 'auch',
      example: 'Also haben wir uns für die Alternative entschieden.',
      german: 'also',
      id: 1,
      means: 'thus; therefore; so',
      notMeans: 'also',
      wordSlug: 'also',
    },
  ],
}

describe('FalseFriendsPageContent', () => {
  test('lists every false friend in order: German marked and linked to its word page where it has one', () => {
    renderIn(<FalseFriendsPageContent page={page} />)

    expect(screen.getByRole('heading', { level: 1, name: 'False friends' })).toBeInTheDocument()
    expect(screen.getByText('2 false friends')).toBeInTheDocument()
    const items = within(screen.getByTestId('false-friends')).getAllByRole('listitem')
    expect(items).toHaveLength(2)

    const advokat = within(items[0]).getByRole('heading', { level: 2, name: 'Advokat' })
    expect(within(advokat).queryByRole('link')).toBeNull()
    expect(within(advokat).getByText('Advokat')).toHaveAttribute('lang', 'de')

    const also = within(items[1]).getByRole('link', { name: 'also' })
    expect(also).toHaveAttribute('href', '/words/also')
    expect(also).toHaveAttribute('lang', 'de')
    expect(within(items[1]).getByText('thus; therefore; so')).toBeInTheDocument()
    expect(within(items[1]).getByText('Does not mean')).toBeInTheDocument()
    expect(within(items[1]).getByText('For “also”, say')).toBeInTheDocument()
    expect(within(items[1]).getByText('auch')).toHaveAttribute('lang', 'de')
    expect(within(items[1]).getByText('Also haben wir uns für die Alternative entschieden.')).toHaveAttribute('lang', 'de')
  })

  test('the Bangla UI', () => {
    renderIn(<FalseFriendsPageContent page={page} />, 'bn')
    expect(screen.getByRole('heading', { level: 1, name: bnMessages.FalseFriends.title })).toBeInTheDocument()
  })

  test('the word list links to the page', () => {
    renderIn(<FalseFriendsLink />)
    expect(screen.getByRole('link', { name: 'False friends: German words that look English' })).toHaveAttribute(
      'href',
      '/false-friends',
    )
  })
})
