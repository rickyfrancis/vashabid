import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test } from 'vitest'

import enMessages from '../../../messages/en.json'
import { render, screen } from '@/test/render'
import type { WordPronunciationViewModel } from './pronunciation-view-model'
import { WordPronunciation, WordRecording } from './word-pronunciation'

const hoeren: WordPronunciationViewModel = {
  commonsFileUrl: 'https://commons.wikimedia.org/wiki/File:De-h%C3%B6ren.ogg',
  hyphenation: 'hö·ren',
  ipa: '[ˈhøːʁən]',
  recordingUrl: 'https://upload.wikimedia.org/wikipedia/commons/transcoded/8/8e/De-hören.ogg/De-hören.ogg.mp3',
}

function renderWith(children: React.ReactNode) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
      {children}
    </NextIntlClientProvider>,
  )
}

describe("a word's pronunciation", () => {
  test('shows the IPA and the hyphenation', () => {
    renderWith(<WordPronunciation pronunciation={hoeren} />)

    expect(screen.getByText('[ˈhøːʁən]')).toBeInTheDocument()
    expect(screen.getByText('hö·ren')).toBeInTheDocument()
    expect(screen.getByText(/IPA pronunciation/)).toHaveClass('sr-only')
    expect(screen.getByText(/Hyphenation/)).toHaveClass('sr-only')
  })

  test('shows nothing without IPA or hyphenation', () => {
    const { container } = renderWith(
      <WordPronunciation pronunciation={{ commonsFileUrl: null, hyphenation: null, ipa: null, recordingUrl: null }} />,
    )

    expect(container).toBeEmptyDOMElement()
  })

  test('plays the pronunciation recording in a plain audio element that loads nothing until played', () => {
    renderWith(<WordRecording headword="hören" pronunciation={hoeren} />)

    const audio = screen.getByLabelText('Pronunciation of hören')
    expect(audio.tagName).toBe('AUDIO')
    expect(audio).toHaveAttribute('controls')
    expect(audio).toHaveAttribute('preload', 'none')
    expect(audio).toHaveAttribute('src', hoeren.recordingUrl)
  })

  test('says so when the word has no recording', () => {
    renderWith(<WordRecording headword="das Okay" pronunciation={{ ...hoeren, commonsFileUrl: null, recordingUrl: null }} />)

    expect(screen.queryByLabelText(/Pronunciation of/)).not.toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent('No recording yet')
  })
})
