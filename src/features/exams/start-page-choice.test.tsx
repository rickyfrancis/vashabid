import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

const { saveStartPage } = vi.hoisted(() => ({ saveStartPage: vi.fn() }))
vi.mock('./start-page-actions', () => ({ saveStartPage }))

import bn from '../../../messages/bn.json'
import en from '../../../messages/en.json'
import { StartPageChoice, type StartPageChoiceProps } from './start-page-choice'

const show = (props: StartPageChoiceProps, locale: 'bn' | 'en' = 'en') =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? en : bn}>
      <StartPageChoice {...props} />
    </NextIntlClientProvider>,
  )

beforeEach(() => void saveStartPage.mockReset().mockResolvedValue(true))

describe.each(['ui', 'ds'] as const)('the choice of a start page (#213), %s', (look) => {
  test.each([
    ['en', 'Start page', ['Home', 'DTZ B1', 'Leben in Deutschland']],
    ['bn', 'শুরুর পাতা', ['হোম', 'DTZ B1', 'Leben in Deutschland']],
  ] as const)('offers the home and each exam of the account, the chosen one marked (%s)', (locale, legend, names) => {
    show({ chosen: 'lid', granted: ['dtz-b1', 'lid'], look }, locale)

    const radios = within(screen.getByRole('group', { name: legend })).getAllByRole<HTMLInputElement>('radio')
    expect(radios.map((radio) => radio.labels?.[0].textContent?.trim())).toEqual(names)
    expect(radios.map((radio) => radio.checked)).toEqual([false, false, true])
    expect(screen.getByText('Leben in Deutschland')).toHaveAttribute('lang', 'de')
  })

  test('offers no exam the account may not use', () => {
    show({ chosen: 'home', granted: ['lid'], look })

    expect(screen.getAllByRole('radio')).toHaveLength(2)
    expect(screen.queryByText('DTZ B1')).toBeNull()
  })

  test('is not there for an account without any exam', () => {
    const { container } = show({ chosen: 'home', granted: [], look })

    expect(container).toBeEmptyDOMElement()
  })

  test('keeps each choice at once, and says so', async () => {
    show({ chosen: 'home', granted: ['dtz-b1'], look })
    fireEvent.click(screen.getByRole('radio', { name: 'DTZ B1' }))

    expect(saveStartPage).toHaveBeenCalledExactlyOnceWith('dtz-b1')
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Your start page is saved.'))
  })

  test('goes back to what is stored when saving fails', async () => {
    saveStartPage.mockResolvedValue(false)
    show({ chosen: 'home', granted: ['dtz-b1'], look })
    fireEvent.click(screen.getByRole('radio', { name: 'DTZ B1' }))

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('That could not be saved.'))
    expect(screen.getByRole('radio', { name: 'Home' })).toBeChecked()
  })

  test('leaves the radios usable and the focus in place while it saves; the last choice wins', async () => {
    const answers: ((saved: boolean) => void)[] = []
    saveStartPage.mockImplementation(() => new Promise<boolean>((resolve) => answers.push(resolve)))
    show({ chosen: 'home', granted: ['dtz-b1', 'lid'], look })
    const [home, dtz, lid] = screen.getAllByRole('radio')

    dtz.focus()
    fireEvent.click(dtz)
    expect(document.activeElement).toBe(dtz)
    expect(screen.getByRole('group')).not.toHaveAttribute('disabled')
    for (const radio of [home, dtz, lid]) expect(radio).toBeEnabled()
    fireEvent.click(lid)

    await act(async () => answers[0](false))
    expect(lid).toBeChecked()
    await act(async () => answers[1](true))
    expect(lid).toBeChecked()
    expect(screen.getByRole('status')).toHaveTextContent('Your start page is saved.')
  })

  test('goes back to the last choice that was kept when the last one fails', async () => {
    saveStartPage.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    show({ chosen: 'home', granted: ['dtz-b1', 'lid'], look })
    await act(async () => void fireEvent.click(screen.getByRole('radio', { name: 'DTZ B1' })))
    await act(async () => void fireEvent.click(screen.getByRole('radio', { name: 'Leben in Deutschland' })))

    expect(screen.getByRole('radio', { name: 'DTZ B1' })).toBeChecked()
  })
})
