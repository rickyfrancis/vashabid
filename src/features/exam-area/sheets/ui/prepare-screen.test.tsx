import { NextIntlClientProvider } from 'next-intl'
import { renderToString } from 'react-dom/server'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, within } from '@/test/render'
import enMessages from '../../../../../messages/en.json'
import type { PreparedTest } from '../prepared'
import { PrepareScreen } from './prepare-screen'

const { listPreparedTest, refresh, savePreparedTest } = vi.hoisted(() => ({ listPreparedTest: vi.fn(), refresh: vi.fn(), savePreparedTest: vi.fn() }))
vi.mock('../prepared-actions', () => ({ listPreparedTest, savePreparedTest }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
  useRouter: () => ({ refresh }),
}))

const one: PreparedTest = { address: 'https://youtu.be/abcDEF12_-3', id: 20, key: { 1: { right: 'b' }, 2: { wrong: ['a'] } }, name: 'Prepared 1', parts: ['hoeren-1'], unlisted: false }
const off: PreparedTest = { address: 'Musterbuch', id: 21, key: {}, name: 'Prepared 2', parts: ['lesen-4'], unlisted: true }

beforeEach(() => {
  vi.clearAllMocks()
  savePreparedTest.mockResolvedValue({ id: 30, kind: 'saved' })
  listPreparedTest.mockResolvedValue(true)
})

const screenOf = (tests: PreparedTest[]) => (
  <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Berlin">
    <PrepareScreen look="teal" tests={tests} />
  </NextIntlClientProvider>
)

async function show(tests: PreparedTest[] = [one, off]) {
  render(screenOf(tests))
  await act(async () => {})
}

const tap = (element: HTMLElement) => act(async () => void fireEvent.click(element))
const button = (name: RegExp | string) => screen.getByRole('button', { name })
const type = (label: string, value: string) => act(async () => void fireEvent.change(screen.getByLabelText(label), { target: { value } }))
const boxOf = (number: number, letter: string) => within(screen.getByRole('radiogroup', { name: `Frage ${number}` })).getByRole('radio', { name: new RegExp(`^${letter}\\b`) })

describe('preparing a test (#261)', () => {
  test('takes no tap before the page is ready, so that nothing typed is lost with a page loaded anew', async () => {
    const container = document.body.appendChild(document.createElement('div'))
    container.innerHTML = renderToString(screenOf([one]))
    const controls = () => [button('Mark the right answers'), button('Change: Prepared 1'), button('Take from the list: Prepared 1')]
    for (const control of controls()) expect(control).toBeDisabled()
    render(screenOf([one]), { container, hydrate: true })
    await act(async () => {})
    for (const control of controls()) expect(control).toBeEnabled()
  })

  test('takes link, name and parts without a head, then the right answers on the sheet, which may stay incomplete', async () => {
    await show([])
    expect(screen.queryByLabelText('Town')).not.toBeInTheDocument()
    await type('Link or name of the book', 'youtu.be/xyzDEF12_-3')
    await type('Name of the test', 'Prepared 3')
    await tap(screen.getByRole('checkbox', { name: 'All of Hören' }))
    await tap(button('Mark the right answers'))

    const sheet = screen.getByRole('region', { name: 'Antwortbogen' })
    expect(within(sheet).queryByText('Name:')).not.toBeInTheDocument()
    expect(within(sheet).queryByRole('button', { name: 'Unterschreiben' })).not.toBeInTheDocument()
    expect(screen.getByText('0 of 20 marked')).toBeInTheDocument()

    await tap(boxOf(1, 'a'))
    await tap(boxOf(1, 'c'))
    await tap(boxOf(2, 'b'))
    await tap(boxOf(2, 'b'))
    await tap(boxOf(3, 'a'))
    expect(boxOf(1, 'c')).toHaveAttribute('aria-checked', 'true')
    expect(boxOf(1, 'a')).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByText('2 of 20 marked')).toBeInTheDocument()

    await tap(button('Save'))
    expect(savePreparedTest).toHaveBeenCalledWith(null, { entry: 'youtu.be/xyzDEF12_-3', key: { 1: 'c', 3: 'a' }, name: 'Prepared 3', parts: ['hoeren-1', 'hoeren-2', 'hoeren-3', 'hoeren-4'] })
    expect(refresh).toHaveBeenCalled()
    expect(screen.getByText('“Prepared 3” is saved.')).toBeInTheDocument()
  })

  test('says what is wrong before the sheet, and offers the prepared test of the same link', async () => {
    await show()
    await tap(button('Mark the right answers'))
    expect(screen.getByText('Enter a web link or the name of a book.')).toBeInTheDocument()
    expect(screen.getByText('Choose at least one part.')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Antwortbogen' })).not.toBeInTheDocument()

    await type('Link or name of the book', 'https://www.youtube.com/watch?v=abcDEF12_-3')
    await type('Name of the test', 'another')
    await tap(screen.getByRole('checkbox', { name: 'All of Hören' }))
    await tap(button('Mark the right answers'))
    expect(screen.getByRole('alert')).toHaveTextContent('This test is prepared already: “Prepared 1”.')
    expect(screen.queryByRole('region', { name: 'Antwortbogen' })).not.toBeInTheDocument()
  })

  test('changes a test with what it has filled in', async () => {
    await show()
    await tap(button('Change: Prepared 1'))
    expect(screen.getByLabelText('Name of the test')).toHaveValue('Prepared 1')
    await tap(button('Mark the right answers'))
    expect(boxOf(1, 'b')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText('Finished sheets are scored again with what you change.')).toBeInTheDocument()
    await tap(boxOf(1, 'b'))
    await tap(boxOf(4, 'a'))
    await tap(button('Save'))
    expect(savePreparedTest).toHaveBeenCalledWith(20, { entry: one.address, key: { 4: 'a' }, name: 'Prepared 1', parts: ['hoeren-1'] })
  })

  test('keeps the sheet and says so where it could not be saved', async () => {
    savePreparedTest.mockRejectedValue(new TypeError('Failed to fetch'))
    await show()
    await tap(button('Change: Prepared 1'))
    await tap(button('Mark the right answers'))
    await tap(boxOf(4, 'a'))
    await tap(button('Save'))
    expect(screen.getByRole('alert')).toHaveTextContent('That did not work. Please try again.')
    expect(boxOf(4, 'a')).toHaveAttribute('aria-checked', 'true')
  })

  test('takes a test from the list and puts it back', async () => {
    await show()
    const list = screen.getByRole('region', { name: 'Prepared tests' })
    expect(within(list).getByText('Not on the list')).toBeInTheDocument()
    await tap(button('Take from the list: Prepared 1'))
    expect(listPreparedTest).toHaveBeenCalledWith(20, false)
    await tap(button('Put back on the list: Prepared 2'))
    expect(listPreparedTest).toHaveBeenCalledWith(21, true)
    expect(refresh).toHaveBeenCalledTimes(2)
  })
})
