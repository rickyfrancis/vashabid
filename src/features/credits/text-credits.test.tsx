import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { render, screen } from '@/test/render'
import { LicenseText } from './credit-line'
import { ExerciseCredit, ExplanationCredit } from './text-credits'

function renderIn(children: React.ReactNode, locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      {children}
    </NextIntlClientProvider>,
  )
}

const boise = {
  license: 'CC BY 4.0',
  title: 'Die Substantive – Nouns',
  url: 'https://boisestate.pressbooks.pub/grammardeutschimblickgerm101/chapter/nouns/',
}
const zum = {
  author: 'Karl Kirst',
  license: 'CC BY-SA 4.0',
  url: 'https://apps.zum.de/apps/31417',
  urlShowsAnswer: false,
}
const tatoeba = {
  author: 'Tatoeba contributors; gap-fill made by Wörter',
  license: 'CC BY 2.0 FR',
  url: 'https://tatoeba.org/sentences/show/967155',
  urlShowsAnswer: true,
}

test('a license text reads as it is written: no gap between a linked license and the full stop after it', () => {
  const text = 'CC BY 4.0 or CC BY-NC 4.0. Others are not linked'
  const { container } = renderIn(<LicenseText text={text} />)

  expect(container.textContent).toBe(text)
  expect(screen.getByRole('link', { name: 'CC BY-NC 4.0 (opens in a new tab)' })).toBeInTheDocument()
})

describe("an explanation's credit", () => {
  test('names the page it comes from and its license, each a link that opens in a new tab, and says it was adapted', () => {
    const { container } = renderIn(<ExplanationCredit credit={boise} />)

    expect(container).toHaveTextContent('Adapted from: Die Substantive – Nouns')
    const title = screen.getByRole('link', { name: 'Die Substantive – Nouns (opens in a new tab)' })
    expect(title).toHaveAttribute('href', boise.url)
    expect(title).toHaveAttribute('target', '_blank')
    expect(title).toHaveAttribute('rel', 'noopener noreferrer')
    expect(container).toHaveTextContent('License: CC BY 4.0')
    expect(screen.getByRole('link', { name: 'CC BY 4.0 (opens in a new tab)' })).toHaveAttribute(
      'href',
      'https://creativecommons.org/licenses/by/4.0/',
    )
  })

  test('is in Bangla in the Bangla UI, and nothing without a source', () => {
    const { container } = renderIn(<ExplanationCredit credit={boise} />, 'bn')
    expect(container).toHaveTextContent('লাইসেন্স: CC BY 4.0')
    expect(container).not.toHaveTextContent('Adapted')

    expect(renderIn(<ExplanationCredit credit={null} />).container).toBeEmptyDOMElement()
  })

  test('without a title the link still has a name', () => {
    renderIn(<ExplanationCredit credit={{ ...boise, title: null }} />)
    expect(screen.getByRole('link', { name: 'Source page (opens in a new tab)' })).toHaveAttribute('href', boise.url)
  })
})

describe("an exercise's credit", () => {
  test('names its author, its page and its license', () => {
    const { container } = renderIn(<ExerciseCredit answered={false} credit={zum} />)

    expect(container).toHaveTextContent('Author: Karl Kirst')
    expect(screen.getByRole('link', { name: 'Source page (opens in a new tab)' })).toHaveAttribute('href', zum.url)
    expect(screen.getByRole('link', { name: 'CC BY-SA 4.0 (opens in a new tab)' })).toBeInTheDocument()
  })

  test("links a Tatoeba sentence's page, which holds the answer, only once the exercise is answered", () => {
    const { container } = renderIn(<ExerciseCredit answered={false} credit={tatoeba} />)
    expect(container).toHaveTextContent('Author: Tatoeba contributors; gap-fill made by Wörter')
    expect(screen.getByRole('link', { name: 'CC BY 2.0 FR (opens in a new tab)' })).toBeInTheDocument()
    expect(container.innerHTML).not.toContain('967155')

    renderIn(<ExerciseCredit answered credit={tatoeba} />)
    expect(screen.getByRole('link', { name: 'Source page (opens in a new tab)' })).toHaveAttribute('href', tatoeba.url)
  })

  test('leaves out an unknown author, shows a license without a deed as text, and nothing without a credit', () => {
    const { container } = renderIn(<ExerciseCredit answered={false} credit={{ ...zum, author: null, license: 'PD' }} />)
    expect(container).not.toHaveTextContent('Author')
    expect(container).toHaveTextContent('License: PD')
    expect(screen.getAllByRole('link')).toHaveLength(1)

    expect(renderIn(<ExerciseCredit answered credit={null} />).container).toBeEmptyDOMElement()
  })
})
