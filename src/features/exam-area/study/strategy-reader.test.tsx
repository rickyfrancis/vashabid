import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test } from 'vitest'

import { act, fireEvent, render, screen } from '@/test/render'
import enMessages from '../../../../messages/en.json'
import { StrategyReader, StrategyTitle } from './strategy-reader'

const english = { body: '## Time\n\nThree minutes.', language: 'en' as const, part: 'schreiben', title: 'How the writing part works' }
const german = { body: '## Die Zeit\n\nDrei Minuten.', language: 'de' as const, part: 'schreiben', title: 'So funktioniert es' }
const show = (pages: (typeof english | typeof german)[]) =>
  render(<NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC"><StrategyReader pages={pages} /></NextIntlClientProvider>)

beforeEach(() => {
  delete document.documentElement.dataset.studyLanguage
  localStorage.clear()
})

describe('the language of the strategy page (#195)', () => {
  test('is English unless German is chosen, and the choice is kept on the device', async () => {
    const { unmount } = show([english, german])
    expect(screen.getByRole('radio', { name: 'English' })).toBeChecked()
    await act(async () => { fireEvent.click(screen.getByRole('radio', { name: 'Deutsch' })) })
    expect(document.documentElement.dataset.studyLanguage).toBe('de')
    expect(localStorage.getItem('study-language')).toBe('de')
    unmount()

    delete document.documentElement.dataset.studyLanguage
    show([english, german])
    expect(document.documentElement.dataset.studyLanguage).toBe('de')
    expect(screen.getByRole('radio', { name: 'Deutsch' })).toBeChecked()
  })

  test('has both texts for the style sheet to choose from, each marked with its language', () => {
    const { container } = show([english, german])
    expect([...container.querySelectorAll('[data-study-text]')].map((each) => [each.getAttribute('lang'), each.textContent])).toEqual([['en', 'TimeThree minutes.'], ['de', 'Die ZeitDrei Minuten.']])
  })

  test('has no switch where there is one language', () => {
    show([english])
    expect(screen.queryByRole('radiogroup')).toBeNull()
  })

  test('names each page by its own title in its own language, and leaves out a heading that repeats it', () => {
    const repeated = { ...german, body: '## So funktioniert es\n\n## Die Zeit\n\nDrei Minuten.' }
    const { container } = render(<NextIntlClientProvider locale="bn" messages={enMessages} timeZone="UTC"><h1><StrategyTitle pages={[english, repeated]} /></h1><StrategyReader pages={[english, repeated]} /></NextIntlClientProvider>)
    expect([...container.querySelectorAll('h1 [data-study-text]')].map((each) => [each.getAttribute('lang'), each.textContent])).toEqual([['en', 'How the writing part works'], ['de', 'So funktioniert es']])
    expect(screen.queryByRole('heading', { name: 'So funktioniert es' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'Die Zeit' })).toBeInTheDocument()
  })
})
