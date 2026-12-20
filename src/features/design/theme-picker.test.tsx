// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import messages from '../../../messages/en.json'

const { save, apply } = vi.hoisted(() => ({ save: vi.fn(), apply: vi.fn() }))
vi.mock('./actions', () => ({ saveDesignChoice: save }))
vi.mock('./apply-client', () => ({ applyDesign: apply, preloadThemeFonts: vi.fn() }))

import { ThemePicker } from './theme-picker'

const initial = { theme: 'coded', mode: 'system', textSize: 'normal' } as const
const show = () =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ThemePicker initial={initial} />
    </NextIntlClientProvider>,
  )

beforeEach(() => {
  save.mockReset().mockResolvedValue(undefined)
  apply.mockReset().mockResolvedValue(true)
})

describe('ThemePicker', () => {
  it('applies a choice and stores it', async () => {
    show()
    fireEvent.click(screen.getByRole('radio', { name: /Native/ }))
    await waitFor(() => expect(save).toHaveBeenCalledWith({ theme: 'native', mode: 'system', textSize: 'normal' }))
  })

  it('previews every theme in its own light and dark half', () => {
    const { container } = show()
    const halves = [...container.querySelectorAll('.ds-theme-card .ds-theme-swatch')].map((half) => `${half.getAttribute('data-theme')}/${half.getAttribute('data-mode')}`)
    expect(halves).toEqual(['coded', 'quiet', 'quiet-blue', 'native'].flatMap((theme) => [`${theme}/light`, `${theme}/dark`]))
  })

  it('stores nothing for a choice that a later one overtook, and the later one carries both changes', async () => {
    let finishFirst: (applied: boolean) => void = () => {}
    apply.mockImplementationOnce(() => new Promise((resolve) => { finishFirst = resolve }))
    show()
    fireEvent.click(screen.getByRole('radio', { name: /Native/ }))
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    await act(async () => finishFirst(false))
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith({ theme: 'native', mode: 'dark', textSize: 'normal' })
  })

  it('says so when the choice could not be stored, and keeps what was applied', async () => {
    save.mockRejectedValueOnce(new Error('offline'))
    show()
    fireEvent.click(screen.getByRole('radio', { name: /Quiet ·/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be saved')
    expect(screen.getByRole('radio', { name: /Quiet ·/ })).toBeChecked()
  })

  it('takes the notice away at the next choice', async () => {
    save.mockRejectedValueOnce(new Error('offline'))
    show()
    fireEvent.click(screen.getByRole('radio', { name: /Native/ }))
    await screen.findByRole('alert')
    fireEvent.click(screen.getByRole('radio', { name: 'Light' }))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  })
})
