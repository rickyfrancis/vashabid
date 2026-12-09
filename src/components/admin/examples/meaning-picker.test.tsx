import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

const payloadUI = vi.hoisted(() => ({
  useField: vi.fn(),
  useFormFields: vi.fn(),
}))

vi.mock('@payloadcms/ui', () => payloadUI)

import { MeaningPicker } from './meaning-picker'

let formFields: Record<string, { value?: unknown }>
let value: null | string
const setValue = vi.fn((next: null | string) => {
  value = next
})

const gehen = {
  id: 34,
  meanings: [
    {
      definitionGerman: 'sich zu Fuß fortbewegen',
      englishTerms: [{ term: 'go' }, { term: 'walk' }],
      meaningId: 'a1b2c3d4e5f60718',
    },
    { definitionGerman: null, englishTerms: [{ term: 'work' }], meaningId: '0f1e2d3c4b5a6978' },
  ],
}

function renderPicker() {
  return render(
    <MeaningPicker
      field={{ admin: { description: 'The meaning of the word the example shows.' }, label: 'Meaning', name: 'meaningId', type: 'text' } as never}
      path="meaningId"
    />,
  )
}

async function settle() {
  await act(async () => {
    await Promise.resolve()
  })
}

describe('meaning picker', () => {
  beforeEach(() => {
    value = null
    formFields = { word: { value: 34 } }
    payloadUI.useFormFields.mockImplementation((selector) => selector([formFields, vi.fn()]))
    payloadUI.useField.mockImplementation(() => ({ setValue, value }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    setValue.mockClear()
  })

  test("offers the word's meanings, labelled with their definition and English terms", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ json: async () => gehen, ok: true })
    vi.stubGlobal('fetch', fetchMock)

    renderPicker()
    await settle()

    expect(fetchMock.mock.calls[0][0]).toBe('/api/words/34?depth=0&draft=true&select[meanings]=true')
    const select = screen.getByRole('combobox', { name: 'Meaning' })
    expect([...(select as HTMLSelectElement).options].map((option) => option.textContent)).toEqual([
      'No particular meaning',
      '1. sich zu Fuß fortbewegen (go, walk)',
      '2. work',
    ])
  })

  test('picking a meaning stores its meaning id; "no particular meaning" stores none', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ json: async () => gehen, ok: true }))

    renderPicker()
    await settle()
    const select = screen.getByRole('combobox', { name: 'Meaning' })

    fireEvent.change(select, { target: { value: '0f1e2d3c4b5a6978' } })
    expect(setValue).toHaveBeenLastCalledWith('0f1e2d3c4b5a6978')
    fireEvent.change(select, { target: { value: '' } })
    expect(setValue).toHaveBeenLastCalledWith(null)
  })

  test('shows the stored meaning as picked, and keeps an id the word no longer has visible', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ json: async () => gehen, ok: true }))
    value = 'deadbeefdeadbeef'

    renderPicker()
    await settle()
    const select = screen.getByRole('combobox', { name: 'Meaning' }) as HTMLSelectElement

    expect(select.value).toBe('deadbeefdeadbeef')
    expect(select.selectedOptions[0].textContent).toBe('A meaning the word no longer has (deadbeefdeadbeef)')
  })

  test('asks for the word first when none is picked', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    formFields.word.value = null

    renderPicker()
    await settle()

    expect(fetchMock).not.toHaveBeenCalled()
    expect(screen.getByRole('combobox', { name: 'Meaning' })).toBeDisabled()
    expect(screen.getByText('Pick the word first.')).toBeInTheDocument()
  })
})
