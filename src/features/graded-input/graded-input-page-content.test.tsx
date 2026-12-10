import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { render, screen, within } from '@/test/render'
import { GradedInputPageContent } from './graded-input-page-content'
import type { GradedInputPageViewModel } from './types'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const page: GradedInputPageViewModel = {
  links: [
    {
      account: 'optional',
      cefr: { estimated: false, max: 'A1', min: 'A1' },
      complete: true,
      description: 'Video course for beginners.',
      free: true,
      fromBatch: 1,
      id: 1,
      kinds: ['video', 'text'],
      licenseNote: '© Deutsche Welle. Free; an account only saves progress.',
      name: 'Nicos Weg A1',
      publisher: 'Deutsche Welle',
      termsUrl: 'https://learngerman.dw.com/en/legal-notice/a-57667099',
      transcript: 'full',
      untilBatch: 15,
      url: 'https://learngerman.dw.com/en/nicos-weg/c-36519789',
    },
    {
      account: 'none',
      cefr: { estimated: true, max: 'C2', min: 'C1' },
      complete: false,
      description: 'Easy German’s C1 playlist.',
      free: true,
      fromBatch: 30,
      id: 2,
      kinds: ['video'],
      licenseNote: '© Easy German, on YouTube.',
      name: 'Easy German: C1',
      publisher: 'Easy German',
      termsUrl: null,
      transcript: 'subtitles',
      untilBatch: null,
      url: 'https://www.youtube.com/playlist?list=c1',
    },
  ],
}

function renderPage(viewModel: GradedInputPageViewModel, locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <GradedInputPageContent page={viewModel} />
    </NextIntlClientProvider>,
  )
}

describe('GradedInputPageContent', () => {
  test('lists the links in order with the batch each fits from (and until), kind, CEFR range and license note', () => {
    renderPage(page)

    expect(screen.getByRole('heading', { level: 1, name: 'Graded input' })).toBeInTheDocument()
    const items = within(screen.getByTestId('graded-input-links')).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(within(items[0]).getByRole('heading', { name: /Nicos Weg A1/ })).toBeInTheDocument()
    expect(items[0]).toHaveTextContent('Batches 1–15')
    expect(items[0]).toHaveTextContent('CEFR A1')
    expect(items[0]).toHaveTextContent('Video')
    expect(items[0]).toHaveTextContent('Text')
    expect(items[0]).toHaveTextContent('Full transcript')
    expect(items[0]).toHaveTextContent('Account optional')
    expect(items[0]).toHaveTextContent('© Deutsche Welle. Free; an account only saves progress.')
    expect(items[1]).toHaveTextContent('From batch 30')
    expect(items[1]).toHaveTextContent('CEFR C1–C2')
    expect(items[1]).toHaveTextContent('level estimated')
  })

  test('external links open in a new tab, safely', () => {
    renderPage(page)

    const source = screen.getByRole('link', { name: /Nicos Weg A1/ })
    expect(source).toHaveAttribute('href', 'https://learngerman.dw.com/en/nicos-weg/c-36519789')
    expect(source).toHaveAttribute('target', '_blank')
    expect(source).toHaveAttribute('rel', 'noopener noreferrer')
    expect(source).toHaveAccessibleName(/opens in a new tab/)
    const terms = screen.getByRole('link', { name: /Terms/ })
    expect(terms).toHaveAttribute('href', 'https://learngerman.dw.com/en/legal-notice/a-57667099')
    expect(terms).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getAllByRole('link', { name: /Terms/ })).toHaveLength(1)
  })

  test('without links, says they come with the import', () => {
    renderPage({ links: [] })

    expect(screen.getByText('The graded-input links arrive with the Wörter import.')).toBeInTheDocument()
  })

  test('the Bangla UI', () => {
    renderPage(page, 'bn')

    expect(screen.getByRole('heading', { level: 1, name: 'সহজ পড়া-শোনা' })).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')[1]).toHaveTextContent('ব্যাচ 30 থেকে')
  })
})
