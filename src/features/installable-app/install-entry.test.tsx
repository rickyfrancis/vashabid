import { NextIntlClientProvider } from 'next-intl'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { act, fireEvent, render, screen } from '@/test/render'
import en from '../../../messages/en.json'
import { InstallEntry } from './install-entry'

const show = () =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <InstallEntry />
    </NextIntlClientProvider>,
  )

function userAgent(value: string) {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value })
}

describe('the entry to install the app, in settings', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'userAgent')
    Reflect.deleteProperty(window, 'matchMedia')
  })

  it('offers "Install app" where the browser can install it, and asks the browser when pressed', async () => {
    show()
    const prompt = vi.fn(async () => {})
    const event = Object.assign(new Event('beforeinstallprompt'), { prompt, userChoice: Promise.resolve({ outcome: 'accepted' }) })
    await act(async () => void window.dispatchEvent(event))

    fireEvent.click(screen.getByRole('button', { name: 'Install app' }))

    expect(prompt).toHaveBeenCalled()
  })

  it('explains it for Safari on an iPhone, which has no button for it', () => {
    userAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1')
    show()

    expect(screen.getByText(/Add to Home Screen/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Install app' })).not.toBeInTheDocument()
  })

  it('says so when it is installed and opened as an app', () => {
    window.matchMedia = ((query: string) => ({ addEventListener() {}, matches: query.includes('standalone'), removeEventListener() {} })) as unknown as typeof window.matchMedia
    show()

    expect(screen.getByText('The app is installed on this device.')).toBeInTheDocument()
  })
})
