import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { act, fireEvent, render, screen } from '@/test/render'
import bn from '../../../messages/bn.json'
import en from '../../../messages/en.json'
import { AppRuntime } from './app-runtime'
import { InstallEntry } from './install-entry'
import { memoryStore, Outbox } from './outbox/outbox'

vi.mock('next/navigation', () => ({ usePathname: () => '/en/progress' }))

function fakeWorker({ waiting = false } = {}) {
  const active = { postMessage: vi.fn() }
  const waitingWorker = { postMessage: vi.fn() }
  const registration = { active, addEventListener: vi.fn(), installing: null, update: vi.fn(), waiting: waiting ? waitingWorker : null }
  const handlers: Record<string, (event: unknown) => void> = {}
  const container = { addEventListener: vi.fn((type: string, handler: (event: unknown) => void) => void (handlers[type] = handler)), controller: active, removeEventListener: vi.fn(), ready: Promise.resolve(registration), register: vi.fn(async () => registration) }
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: container })
  return { active, container, handlers, registration, waitingWorker }
}

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value })
}

const show = (props: Partial<React.ComponentProps<typeof AppRuntime>> = {}, messages = en) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <AppRuntime account="a1" outbox={new Outbox(memoryStore(), {})} {...props}>
        <textarea aria-label="letter" defaultValue="" />
      </AppRuntime>
    </NextIntlClientProvider>,
  )

describe('the installable app around the pages', () => {
  beforeEach(() => setOnline(true))
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'serviceWorker')
    Reflect.deleteProperty(navigator, 'onLine')
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('registers the worker and tells it whose page this is, and where', async () => {
    const { active, container } = fakeWorker()
    show()
    await act(async () => {})

    expect(container.register).toHaveBeenCalledWith('/sw.js?build=dev', { scope: '/' })
    expect(active.postMessage).toHaveBeenCalledWith({ account: 'a1', files: [], type: 'account', url: '/en/progress' })
  })

  it('tells the worker the start page, and again when the learner chooses another (#213)', async () => {
    const { active } = fakeWorker()
    const view = show({ home: '/en/exams/dtz-b1' })
    await act(async () => {})
    view.rerender(
      <NextIntlClientProvider locale="en" messages={en}>
        <AppRuntime account="a1" home="/en/exams/lid" outbox={new Outbox(memoryStore(), {})}>
          page
        </AppRuntime>
      </NextIntlClientProvider>,
    )
    await act(async () => {})

    expect(active.postMessage.mock.calls.map(([message]) => message.home)).toEqual(['/en/exams/dtz-b1', '/en/exams/lid'])
  })

  it('shows a calm banner while offline, and takes it away when back online', async () => {
    fakeWorker()
    setOnline(false)
    show()
    expect(screen.getByRole('status')).toHaveTextContent(/You are offline/)

    await act(async () => {
      setOnline(true)
      window.dispatchEvent(new Event('online'))
    })
    expect(screen.queryByText(/You are offline/)).not.toBeInTheDocument()

    await act(async () => {
      setOnline(false)
      window.dispatchEvent(new Event('offline'))
    })
    expect(screen.getByText(/You are offline/)).toBeInTheDocument()
  })

  it('shows the banner when the worker says the site can not be reached, though the browser thinks it is online, and takes it away when the site answers again', async () => {
    const { handlers } = fakeWorker()
    const probe = vi.fn(async () => new Response('', { status: 200 }))
    vi.stubGlobal('fetch', probe)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    show()
    await act(async () => handlers.message({ data: { reachable: false, type: 'network' } }))
    expect(screen.getByText(/You are offline/)).toBeInTheDocument()

    // It looks again by itself.
    await act(async () => void (await vi.advanceTimersByTimeAsync(5_000)))
    expect(probe).toHaveBeenCalled()
    expect(screen.queryByText(/You are offline/)).not.toBeInTheDocument()
  })

  it('says it in Bangla too', () => {
    fakeWorker()
    setOnline(false)
    show({}, bn as unknown as typeof en)
    expect(screen.getByRole('status')).toHaveTextContent('আপনি অফলাইনে আছেন')
  })

  it('offers a new version that is waiting, and activates it without touching what was typed', async () => {
    const { waitingWorker } = fakeWorker({ waiting: true })
    show()
    const letter = screen.getByLabelText('letter')
    fireEvent.change(letter, { target: { value: 'Sehr geehrte Frau Lorenz' } })
    await act(async () => {})

    expect(screen.getByText('New version ready')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Update' }))

    expect(waitingWorker.postMessage).toHaveBeenCalledWith({ type: 'skip-waiting' })
    expect(letter).toHaveValue('Sehr geehrte Frau Lorenz')
  })

  it('activates a waiting version by itself at a quiet moment: when the app goes out of sight', async () => {
    const { waitingWorker } = fakeWorker({ waiting: true })
    show()
    await act(async () => {})
    expect(waitingWorker.postMessage).not.toHaveBeenCalled()

    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
    Reflect.deleteProperty(document, 'visibilityState')

    expect(waitingWorker.postMessage).toHaveBeenCalledWith({ type: 'skip-waiting' })
    expect(screen.queryByText('New version ready')).not.toBeInTheDocument()
  })

  it('says so when the server will not take a recording that waited: nothing goes missing silently', async () => {
    fakeWorker()
    const outbox = new Outbox(memoryStore(), { recording: async () => 'refused' })
    await outbox.add({ account: 'a1', kind: 'recording', payload: 'x', task: 't' })
    show({ outbox })
    await act(async () => {})

    expect(screen.getByText('A recording saved on this device could not be sent. Please record it again.')).toBeInTheDocument()
  })

  it('sends what waits in the outbox when the connection is back', async () => {
    fakeWorker()
    const send = vi.fn(async () => 'sent' as const)
    const outbox = new Outbox(memoryStore(), { recording: send })
    await outbox.add({ account: 'a1', kind: 'recording', payload: 'x', task: 't' })
    await outbox.flush('a1')
    expect(send).toHaveBeenCalledTimes(1)
    await outbox.add({ account: 'a1', kind: 'recording', payload: 'y', task: 't' })
    await outbox.add({ account: 'b2', kind: 'recording', payload: 'z', task: 't' })
    send.mockClear()
    show({ outbox })

    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })

    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0]).toEqual([expect.objectContaining({ account: 'a1', payload: 'y' })])
  })

  it('registers the new worker when the site has a newer build than the page, so that the notice comes', async () => {
    const { container } = fakeWorker()
    vi.stubGlobal('fetch', vi.fn(async () => new Response('b2')))
    show()
    await act(async () => {})
    await act(async () => void window.dispatchEvent(new Event('focus')))

    expect(container.register).toHaveBeenLastCalledWith('/sw.js?build=b2', { scope: '/' })
  })

  it('takes an existing worker away while the development server runs', async () => {
    const { container } = fakeWorker()
    const unregister = vi.fn(async () => true)
    Object.assign(container, { getRegistrations: async () => [{ unregister }] })
    vi.stubEnv('NODE_ENV', 'development')
    show()
    await act(async () => {})
    vi.unstubAllEnvs()

    expect(unregister).toHaveBeenCalled()
    expect(container.register).not.toHaveBeenCalled()
  })

  it('keeps the browser offer to install, which comes before settings is open', async () => {
    fakeWorker()
    const view = show()
    const prompt = vi.fn(async () => {})
    await act(async () => void window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt, userChoice: Promise.resolve({ outcome: 'accepted' }) })))
    view.unmount()

    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <InstallEntry />
      </NextIntlClientProvider>,
    )
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Install app' })))

    expect(prompt).toHaveBeenCalled()
  })

  it('says of a refused recording only to the account it belonged to', async () => {
    fakeWorker()
    const outbox = new Outbox(memoryStore(), { recording: async () => 'refused' })
    await outbox.add({ account: 'a1', kind: 'recording', payload: 'x', task: 't' })
    const view = show({ outbox })
    await act(async () => {})
    view.rerender(
      <NextIntlClientProvider locale="en" messages={en}>
        <AppRuntime account="b2" outbox={outbox}>x</AppRuntime>
      </NextIntlClientProvider>,
    )
    await act(async () => {})

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
