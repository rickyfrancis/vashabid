import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { render, screen } from '@/test/render'
import { CommonsCredit, RecordingCredit } from './recording-credit'

const gretelen = {
  license: 'CC BY-NC 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by-nc/4.0/',
  speaker: 'gretelen',
  speakerUrl: 'https://tatoeba.org/en/user/profile/gretelen',
}

function renderIn(children: React.ReactNode, locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      {children}
    </NextIntlClientProvider>,
  )
}

describe("a recording's credit", () => {
  test('names the speaker and the license as visible text, each a link that opens in a new tab', () => {
    const { container } = renderIn(<RecordingCredit credit={gretelen} />)

    expect(container).toHaveTextContent('Voice: gretelen')
    expect(container).toHaveTextContent('License: CC BY-NC 4.0')
    const speaker = screen.getByRole('link', { name: 'gretelen (opens in a new tab)' })
    const license = screen.getByRole('link', { name: 'CC BY-NC 4.0 (opens in a new tab)' })
    expect(speaker).toHaveAttribute('href', gretelen.speakerUrl)
    expect(license).toHaveAttribute('href', gretelen.licenseUrl)
    for (const link of [speaker, license]) {
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
      // In the tab order, unlike a tooltip.
      link.focus()
      expect(link).toHaveFocus()
    }
  })

  test('is in Bangla in the Bangla UI', () => {
    const { container } = renderIn(<RecordingCredit credit={gretelen} />, 'bn')

    expect(container).toHaveTextContent('কণ্ঠ: gretelen')
    expect(container).toHaveTextContent('লাইসেন্স: CC BY-NC 4.0')
    expect(screen.getByRole('link', { name: 'gretelen (নতুন ট্যাবে খোলে)' })).toBeInTheDocument()
  })

  test('an unknown license and a speaker without a page are plain text', () => {
    const { container } = renderIn(
      <RecordingCredit credit={{ license: 'CC BY-SA 3.0', licenseUrl: null, speaker: 'Yeti', speakerUrl: null }} />,
    )

    expect(container).toHaveTextContent('Voice: Yeti')
    expect(container).toHaveTextContent('License: CC BY-SA 3.0')
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  test('leaves out what is not known, and shows nothing without a credit', () => {
    const { container, rerender } = renderIn(
      <RecordingCredit credit={{ ...gretelen, speaker: null, speakerUrl: null }} />,
    )
    expect(container).not.toHaveTextContent('Voice')
    expect(container).toHaveTextContent('License: CC BY-NC 4.0')

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <RecordingCredit credit={null} />
      </NextIntlClientProvider>,
    )
    expect(container).toBeEmptyDOMElement()
  })
})

describe("a word recording's credit", () => {
  const fileUrl = 'https://commons.wikimedia.org/wiki/File:De-der.ogg'

  test('links to the Wikimedia Commons file page, which holds its author and license', () => {
    const { container } = renderIn(<CommonsCredit fileUrl={fileUrl} />)

    expect(container).toHaveTextContent('Author and license: Wikimedia Commons')
    expect(screen.getByRole('link', { name: 'Wikimedia Commons (opens in a new tab)' })).toHaveAttribute('href', fileUrl)
  })

  test('is in Bangla in the Bangla UI, and nothing without a file page', () => {
    expect(renderIn(<CommonsCredit fileUrl={fileUrl} />, 'bn').container).toHaveTextContent(
      'নির্মাতা ও লাইসেন্স: Wikimedia Commons',
    )
    expect(renderIn(<CommonsCredit fileUrl={null} />).container).toBeEmptyDOMElement()
  })
})
