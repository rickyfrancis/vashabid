import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, within } from '@/test/render'
import bnMessages from '../../../../../messages/bn.json'
import enMessages from '../../../../../messages/en.json'
import { fixtureStudySource } from '../fixture'
import { LetterReader } from '../letter-reader'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
}))
vi.mock('../study-actions', () => ({ practisePhrase: vi.fn(async () => 'due'), setStudied: vi.fn(async () => 'studied') }))

const source = fixtureStudySource()
const click = (element: HTMLElement) => act(async () => { fireEvent.click(element) })
const type = (element: HTMLElement, value: string) => act(async () => { fireEvent.change(element, { target: { value } }) })
/** A shuffle without luck: the order is reversed, so a test knows where a sentence stands. */
const reverse = () => 0
const show = async (locale: 'bn' | 'en' = 'en', key = 'heizung') => {
  const view = (await source.letterView(key))!
  const letters = await source.letters()
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <LetterReader letters={letters} random={reverse} studied={false} view={view} />
    </NextIntlClientProvider>,
  )
}
const mode = (name: string) => click(screen.getByRole('radio', { name }))

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  delete document.documentElement.dataset.studyView
  localStorage.clear()
})

describe('the mode switch (#196)', () => {
  test('opens in Read; the other modes replace the letter and Read brings it back', async () => {
    await show()
    const switcher = screen.getByRole('radiogroup', { name: 'How to study' })
    expect(within(switcher).getAllByRole('radio').map((radio) => radio.parentElement?.textContent)).toEqual(['Read', 'Variants', 'Assemble', 'Write'])
    expect(screen.getByRole('radio', { name: 'Read' })).toBeChecked()
    expect(screen.getByRole('article', { name: 'The letter' })).toBeVisible()

    await mode('Variants')
    expect(screen.queryByRole('article', { name: 'The letter' })).toBeNull()
    await mode('Read')
    expect(screen.getByRole('article', { name: 'The letter' })).toBeVisible()
  })
})

describe('variants', () => {
  test('a variant is a button that cycles through the original and its options, and a reset puts everything back', async () => {
    await show()
    await mode('Variants')
    const first = () => screen.getByRole('button', { name: /^Deshalb ist es, option 1 of 3/ })
    expect(first()).toBeVisible()
    expect(screen.getAllByRole('button', { name: /Tap for another way to say it/ })).toHaveLength(2)

    await click(first())
    const second = screen.getByRole('button', { name: /^Darum ist es, option 2 of 3/ })
    // The sentence reads correctly with the option and the rest stands unchanged.
    expect(second.closest('[lang="de"]')?.textContent).toBe('Darum ist es in der Wohnung sehr kalt.')
    expect(screen.getByRole('status')).toHaveTextContent('Darum ist es in der Wohnung sehr kalt.')

    await click(second)
    expect(screen.getByRole('button', { name: /^Aus diesem Grund ist es, option 3 of 3/ })).toBeVisible()
    await click(screen.getByRole('button', { name: /^Aus diesem Grund ist es/ }))
    expect(first()).toBeVisible()

    await click(first())
    await click(screen.getByRole('button', { name: /^bis Freitag, option 1 of 2/ }))
    await click(screen.getByRole('button', { name: 'Reset all sentences' }))
    expect(first()).toBeVisible()
    expect(screen.getByRole('button', { name: /^bis Freitag, option 1 of 2/ })).toBeVisible()
  })

  test('shows the letter point by point, with the sentences without a variant as plain text', async () => {
    await show()
    await mode('Variants')
    expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual([
      'Greeting and opening',
      'Point 1 · Beschreiben Sie das Problem.',
      'Point 2 · Sagen Sie, seit wann es so ist.',
      'Point 3 · Fragen Sie nach einem Termin für die Reparatur.',
      'Point 4 · Sagen Sie, bis wann Sie eine Antwort brauchen.',
      'Closing',
    ])
    expect(within(screen.getByRole('region', { name: 'Variants' })).getByText('Das Problem besteht schon seit drei Tagen.')).toBeVisible()
  })
})
