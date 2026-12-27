import { NextIntlClientProvider } from 'next-intl'
import { setTimeout as wait } from 'node:timers/promises'

import { describe, expect, test, vi } from 'vitest'
import enMessages from '../../../messages/en.json'
import { fireEvent, render, screen } from '@/test/render'
import { SUPPORT_MODE_COOKIE } from './support-mode'
import { SupportModeProvider, useSupportMode } from './support-mode-provider'
import { SupportModeSwitcher } from './support-mode-switcher'

function SupportModeValue() {
  const { supportMode, setSupportMode } = useSupportMode()

  return (
    <div>
      <output>{supportMode}</output>
      <button onClick={() => setSupportMode('both')} type="button">
        Set both
      </button>
    </div>
  )
}

describe('SupportModeProvider', () => {
  test('provides the server-resolved initial mode and persists changes', () => {
    render(
      <SupportModeProvider initialMode="bn">
        <SupportModeValue />
      </SupportModeProvider>,
    )

    expect(screen.getByText('bn')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Set both' }))
    expect(screen.getByText('both')).toBeInTheDocument()
    expect(document.cookie).toContain(`${SUPPORT_MODE_COOKIE}=both`)
  })

  test('keeps the new mode on the page when saving it to the account fails, with no error left unhandled', async () => {
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    // Not a mock: a mock handles the promises it returns, to record how they settled.
    const persisted: string[] = []
    const persist = (mode: string) => (persisted.push(mode), Promise.reject(new Error('session-ended')))
    try {
      render(
        <SupportModeProvider initialMode="bn" persist={persist}>
          <SupportModeValue />
        </SupportModeProvider>,
      )
      fireEvent.click(screen.getByRole('button', { name: 'Set both' }))
      await wait(10)

      expect(persisted).toEqual(['both'])
      expect(screen.getByText('both')).toBeInTheDocument()
      expect(unhandled).not.toHaveBeenCalled()
    } finally {
      process.off('unhandledRejection', unhandled)
    }
  })

  test('renders an accessible translated radio group for every mode', () => {
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <SupportModeProvider initialMode="en">
          <SupportModeSwitcher />
        </SupportModeProvider>
      </NextIntlClientProvider>,
    )

    const group = screen.getByRole('group', {
      name: /Learning support/,
    })
    const english = screen.getByRole('radio', { name: 'English' })
    const bangla = screen.getByRole('radio', { name: 'বাংলা' })

    expect(group).toHaveAccessibleDescription(
      'Choose the language used for explanations and translations.',
    )
    expect(english).toBeChecked()

    fireEvent.click(bangla)
    expect(bangla).toBeChecked()
    expect(document.cookie).toContain(`${SUPPORT_MODE_COOKIE}=bn`)
  })
})

describe('a page that sends Bangla only to readers who want it', () => {
  const tree = (initialMode: 'bn' | 'both' | 'en', fetchAgain?: () => void, persist?: () => Promise<void>) => (
    <SupportModeProvider fetchAgain={fetchAgain} initialMode={initialMode} persist={persist}>
      <SupportModeValue />
    </SupportModeProvider>
  )
  const setBoth = () => fireEvent.click(screen.getByRole('button', { name: 'Set both' }))
  const choose = (name: string) => fireEvent.click(screen.getByRole('radio', { name }))
  const switchable = (initialMode: 'bn' | 'both' | 'en') => (
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <SupportModeProvider fetchAgain={() => {}} initialMode={initialMode}>
        <SupportModeSwitcher />
        <SupportModeValue />
      </SupportModeProvider>
    </NextIntlClientProvider>
  )

  test('keeps a choice made while the page was still being fetched for an earlier one', () => {
    const { rerender } = render(switchable('en'))
    choose('বাংলা')
    choose('English')
    rerender(switchable('bn'))
    expect(screen.getByRole('status')).toHaveTextContent('en')

    // A mode resolved after that answer is taken over again.
    rerender(switchable('both'))
    expect(screen.getByRole('status')).toHaveTextContent('both')
  })

  test('keeps the last of three quick choices, whichever fetch answers', () => {
    const { rerender } = render(switchable('en'))
    choose('বাংলা')
    choose('English')
    fireEvent.click(screen.getByRole('button', { name: 'Set both' }))
    rerender(switchable('bn'))
    expect(screen.getByRole('status')).toHaveTextContent('both')
    rerender(switchable('both'))
    expect(screen.getByRole('status')).toHaveTextContent('both')
  })

  test('is fetched again when an English reader switches, once the account has the new mode', async () => {
    let saved: () => void = () => {}
    const fetchAgain = vi.fn()
    render(tree('en', fetchAgain, () => new Promise<void>((done) => (saved = done))))

    setBoth()
    await wait(0)
    expect(fetchAgain).not.toHaveBeenCalled()
    saved()
    await wait(0)
    expect(fetchAgain).toHaveBeenCalledOnce()
  })

  test('is not fetched again by a reader who has its Bangla already', async () => {
    const fetchAgain = vi.fn()
    render(tree('bn', fetchAgain))

    setBoth()
    await wait(0)
    expect(fetchAgain).not.toHaveBeenCalled()
  })

  test('takes over a mode the server has since resolved', () => {
    const { rerender } = render(tree('en'))
    rerender(tree('bn'))
    expect(screen.getByRole('status')).toHaveTextContent('bn')
  })
})
