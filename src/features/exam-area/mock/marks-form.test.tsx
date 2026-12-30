import { NextIntlClientProvider } from 'next-intl'
import { renderToString } from 'react-dom/server'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, within } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { typeSheetMarks } from './actions'
import { MarksForm } from './marks-form'
import type { MockSheet } from './types'

vi.mock('./actions', () => ({ typeSheetMarks: vi.fn(async () => ({ kind: 'failed' })) }))

/** A form with fewer items than the exam's: its numbers and boxes are its own, not those of the whole sheet. */
const sheet: MockSheet = {
  form: { number: 1, title: 'Übungssatz 1' },
  hasSchreiben: false,
  items: [
    { choices: ['richtig', 'falsch'], number: 1, part: 'hoeren-3' },
    { choices: ['a', 'b', 'c'], number: 2, part: 'hoeren-3' },
    { choices: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'x'], number: 3, part: 'lesen-2' },
  ],
}

const formOf = (locale: 'bn' | 'en' = 'en') => (
  <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
    <MarksForm look="grey" sheet={sheet} />
  </NextIntlClientProvider>
)
const show = (locale: 'bn' | 'en' = 'en') => render(formOf(locale))

/** The server's page, on which no script runs yet. */
function served() {
  const container = document.body.appendChild(document.createElement('div'))
  container.innerHTML = renderToString(formOf())
  return container
}

const onSheet = (name = 'On the answer sheet') => screen.getByRole('switch', { name })
const box = (number: number, letter: string) => within(screen.getByRole('radiogroup', { name: `Frage ${number}` })).getByRole('radio', { name: letter })
const save = () => act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Score the answer sheet' })))
const sent = () => Object.fromEntries([...vi.mocked(typeSheetMarks).mock.lastCall![3].entries()].filter(([key]) => key.startsWith('m-')))

beforeEach(() => vi.mocked(typeSheetMarks).mockClear())

describe('the marks of a printed answer sheet, on the sheet (#261)', () => {
  test('the form is shown as before until the switch is on', () => {
    show()
    expect(onSheet()).not.toBeChecked()
    expect(screen.getAllByRole('combobox')).toHaveLength(3)
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument()
  })

  test("has the mock's numbers with their boxes, and sends what the form would send", async () => {
    show()
    fireEvent.click(onSheet())
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Antwortbogen' })).toHaveAttribute('data-look', 'grey')
    expect(screen.getAllByRole('radio').map((each) => each.getAttribute('data-box'))).toEqual(['1-richtig', '1-falsch', '2-a', '2-b', '2-c'])

    fireEvent.click(box(1, 'falsch'))
    fireEvent.click(box(2, 'a'))
    // Another box moves the cross; the crossed one takes it away.
    fireEvent.click(box(2, 'c'))
    fireEvent.click(screen.getByRole('button', { name: '2 Lesen' }))
    fireEvent.click(box(3, 'x'))
    fireEvent.click(box(3, 'x'))
    await save()
    expect(vi.mocked(typeSheetMarks).mock.lastCall!.slice(0, 2)).toEqual([1, 'en'])
    expect(sent()).toEqual({ 'm-1': 'falsch', 'm-2': 'c', 'm-3': '' })
  })

  test('what was chosen stays when the view is changed', async () => {
    show()
    fireEvent.change(screen.getByRole('combobox', { name: '1' }), { target: { value: 'richtig' } })
    fireEvent.click(onSheet())
    expect(box(1, 'richtig')).toBeChecked()
    fireEvent.click(box(2, 'b'))
    fireEvent.click(onSheet())
    expect(screen.getByRole('combobox', { name: '2' })).toHaveValue('b')
    await save()
    expect(sent()).toEqual({ 'm-1': 'richtig', 'm-2': 'b', 'm-3': '' })
  })

  test('the switch is in the interface language', () => {
    show('bn')
    expect(onSheet('উত্তরপত্রে')).toBeInTheDocument()
  })

  test('a mark chosen before the page is ready stays, in the form and on the sheet', async () => {
    const container = served()
    fireEvent.change(screen.getByRole('combobox', { name: '1' }), { target: { value: 'richtig' } })
    render(formOf(), { container, hydrate: true })
    await act(async () => {})

    fireEvent.change(screen.getByRole('combobox', { name: '2' }), { target: { value: 'b' } })
    expect(screen.getByRole('combobox', { name: '1' })).toHaveValue('richtig')
    fireEvent.click(onSheet())
    expect(box(1, 'richtig')).toBeChecked()
    await save()
    expect(sent()).toEqual({ 'm-1': 'richtig', 'm-2': 'b', 'm-3': '' })
  })

  test('the switch takes no tap before the page is ready', async () => {
    const container = served()
    expect(onSheet()).toBeDisabled()
    render(formOf(), { container, hydrate: true })
    await act(async () => {})
    expect(onSheet()).toBeEnabled()
  })
})
