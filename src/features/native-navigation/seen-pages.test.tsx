// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'

const { refresh, forget, path } = vi.hoisted(() => ({ refresh: vi.fn(), forget: vi.fn(), path: { current: '/en' } }))
const router = vi.hoisted(() => ({}) as Record<string, unknown>)
Object.assign(router, { forget, refresh })
vi.mock('next/navigation', () => ({ useParams: () => ({ locale: 'en' }), usePathname: () => path.current, useRouter: () => router }))

const { SeenPages } = await import('./seen-pages')
const { OnScreen } = await import('./on-screen')

import { fetchedAhead } from './fetched-ahead'
import { ON_SCREEN_WAIT_MS } from './on-screen-request'

const response = (status: number, build = 'dev') => ({ status, ok: status >= 200 && status < 300, text: async () => build }) as Response

const flush = async () => {
  await act(async () => {
    for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

const setVisibilityState = (state: DocumentVisibilityState) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
}

const ping = async (impl: (init?: RequestInit) => Promise<Response>) => {
  const fetchMock = vi.fn((input: unknown, init?: RequestInit) =>
    impl(init),
  )
  vi.stubGlobal('fetch', fetchMock)
  const view = render(<SeenPages account="abc" />)
  await flush()
  return { ...view, fetchMock }
}

const shown = async () => {
  await act(async () => {
    window.dispatchEvent(new Event('next:shown-from-cache'))
  })
  await flush()
}

beforeEach(() => {
  path.current = '/en'
  fetchedAhead.clear()
  refresh.mockReset()
  forget.mockReset()
  setVisibilityState('visible')
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('SeenPages', () => {
  it('renders nothing', async () => {
    const { container } = await ping(async () => response(200))
    expect(container.innerHTML).toBe('')
    expect(container.childElementCount).toBe(0)
  })

  it('does not refresh on mount', async () => {
    await ping(async () => response(200))
    expect(refresh).not.toHaveBeenCalled()
  })

  it('refreshes after a tick when the page is shown from the cache', async () => {
    await ping(async () => response(200))
    await shown()
    expect(refresh).toHaveBeenCalledWith({ keepCache: true })
  })

  it('refreshes when the document becomes visible again', async () => {
    await ping(async () => response(200))
    setVisibilityState('hidden')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()
    expect(refresh).not.toHaveBeenCalled()
    setVisibilityState('visible')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()
    expect(refresh).toHaveBeenCalledWith({ keepCache: true })
  })

  it('defers the refresh while a dialog is open and runs it once the dialog is removed', async () => {
    await ping(async () => response(200))
    const dialog = document.createElement('dialog')
    dialog.setAttribute('open', '')
    document.body.append(dialog)
    await shown()
    expect(refresh).not.toHaveBeenCalled()
    await act(async () => {
      dialog.remove()
    })
    await flush()
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(refresh).toHaveBeenCalledWith({ keepCache: true })
  })

  it('runs the deferred refresh after a focused text field loses focus', async () => {
    await ping(async () => response(200))
    const field = document.createElement('textarea')
    document.body.append(field)
    field.focus()
    await shown()
    expect(refresh).not.toHaveBeenCalled()
    await act(async () => {
      field.blur()
    })
    await flush()
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(refresh).toHaveBeenCalledWith({ keepCache: true })
  })

  it('asks which build answers before refreshing', async () => {
    const { fetchMock } = await ping(async () => response(200))
    await shown()
    expect(fetchMock).toHaveBeenCalledWith('/build-id.txt', { cache: 'no-store' })
    expect(refresh).toHaveBeenCalledWith({ keepCache: true })
  })

  it('does not refresh once a newer build answers: that would load the page anew, and lose unsent work', async () => {
    await ping(async () => response(200, 'newer1\n'))
    await shown()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('does not refresh when the question gets no answer', async () => {
    await ping(async () => {
      throw new Error('offline')
    })
    await shown()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('forgets cached pages after a successful same-origin POST', async () => {
    const { fetchMock } = await ping(async (init) =>
      response(init?.method === 'HEAD' ? 200 : 200),
    )
    await act(async () => {
      await window.fetch('/api/answers', { method: 'POST' })
    })
    expect(fetchMock).toHaveBeenCalled()
    expect(forget).toHaveBeenCalledTimes(1)
  })

  it('does not forget after a GET', async () => {
    await ping(async (init) => response(init?.method === 'HEAD' ? 200 : 200))
    await act(async () => {
      await window.fetch('/api/answers')
    })
    expect(forget).not.toHaveBeenCalled()
  })

  it('forgets after a POST answered with an error: it may have written all the same', async () => {
    await ping(async (init) => response(init?.method === 'POST' ? 500 : 200))
    await act(async () => {
      await window.fetch('/api/answers', { method: 'POST' })
    })
    expect(forget).toHaveBeenCalledTimes(1)
  })

  it('forgets after a POST whose reply is lost', async () => {
    await ping(async (init) => {
      if (init?.method === 'POST') throw new Error('offline')
      return response(200)
    })
    await act(async () => {
      await expect(window.fetch('/api/answers', { method: 'POST' })).rejects.toThrow('offline')
    })
    expect(forget).toHaveBeenCalledTimes(1)
  })

  it('keeps the cached pages when a page on screen has what it showed stored (#221): they show the same', async () => {
    fetchedAhead.set('en /exams/dtz-b1', Date.now())
    await ping(async () => response(204))
    await act(async () => {
      await window.fetch('/bn/on-screen', { method: 'POST' })
    })
    expect(forget).not.toHaveBeenCalled()
    expect(fetchedAhead.size).toBe(1)
  })

  it('lets the tabs be fetched ahead again after a write, and after signing in or out', async () => {
    fetchedAhead.set('en /exams/dtz-b1', Date.now())
    const { rerender } = await ping(async () => response(200))
    expect(fetchedAhead.size).toBe(1)
    await act(async () => {
      await window.fetch('/api/users/logout', { method: 'POST' })
    })
    expect(fetchedAhead.size).toBe(0)
    fetchedAhead.set('en /exams/dtz-b1', Date.now())
    rerender(<SeenPages account="none" />)
    expect(fetchedAhead.size).toBe(0)
  })

  it.each(['/en/exams/lid/cards', '/bn/exams/lid/quiz/staat', '/en/exams/dtz-b1/mock/7'])('never refreshes %s: its screen holds its own place', async (address) => {
    path.current = address
    await ping(async () => response(200))
    await shown()
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('does not forget after a POST to another origin', async () => {
    await ping(async (init) => response(init?.method === 'HEAD' ? 200 : 200))
    await act(async () => {
      await window.fetch('https://example.com/api/answers', { method: 'POST' })
    })
    expect(forget).not.toHaveBeenCalled()
  })

  /** Another tab of this browser says whose pages it shows. */
  const otherTab = async (account: string) => {
    const channel = new BroadcastChannel('vb-account')
    channel.postMessage(account)
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    channel.close()
  }
  const tap = () => {
    const link = document.createElement('a')
    link.href = '/en/exams/dtz-b1/results'
    document.body.append(link)
    const event = new MouseEvent('click', { bubbles: true, cancelable: true })
    link.dispatchEvent(event)
    return event
  }
  const mount = async (account = 'abc') => {
    vi.stubGlobal('fetch', vi.fn(async () => response(200)))
    const load = vi.fn()
    const view = render(<SeenPages account={account} load={load} />)
    await flush()
    return { load, view }
  }

  it('forgets at once, and loads the next step anew, when another account takes over in another tab', async () => {
    const { load } = await mount()
    await otherTab('another')
    expect(forget).toHaveBeenCalled()
    expect(load).not.toHaveBeenCalled()
    expect(tap().defaultPrevented).toBe(true)
    expect(load).toHaveBeenCalledWith(expect.stringMatching(/\/en\/exams\/dtz-b1\/results$/))
    await shown()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('loads a step made without a link anew as well', async () => {
    const { load, view } = await mount()
    await otherTab('another')
    path.current = '/en/back'
    view.rerender(<SeenPages account="abc" load={load} />)
    expect(load).toHaveBeenCalledWith(expect.any(String))
  })

  it('goes on as before once the same account is back', async () => {
    const { load } = await mount()
    await otherTab('none')
    await otherTab('abc')
    expect(tap().defaultPrevented).toBe(false)
    expect(load).not.toHaveBeenCalled()
  })

  it('says whose pages it shows, and keeps nothing in the browser', async () => {
    const heard = vi.fn()
    const channel = new BroadcastChannel('vb-account')
    channel.onmessage = ({ data }) => heard(data)
    await mount()
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    channel.close()
    expect(heard).toHaveBeenCalledWith('abc')
    expect(window.localStorage.length + window.sessionStorage.length).toBe(0)
  })
})

/** A page shown from the cache has what it shows stored before it is rendered anew, so that it shows the same (#221). */
describe('SeenPages and a page that stores what it shows', () => {
  /** The browser: the build answers at once, the page's request when the test says. */
  async function cachedPageShown() {
    let answer: (reply: Response) => void = () => {}
    let fail: (error: Error) => void = () => {}
    const asked = new Promise<Response>((resolve, reject) => {
      answer = resolve
      fail = reject
    })
    const fetchMock = vi.fn(async (input: unknown) => (String(input).endsWith('/on-screen') ? asked : response(200)))
    vi.stubGlobal('fetch', fetchMock)
    const view = render(<SeenPages account="abc" />)
    await flush()
    // In the order of the router: it says that the page came from its cache, then the page stands.
    await act(async () => {
      window.dispatchEvent(new Event('next:shown-from-cache'))
      view.rerender(
        <>
          <SeenPages account="abc" />
          <OnScreen plan="shown" />
        </>,
      )
    })
    await flush()
    expect(fetchMock).toHaveBeenCalledWith('/en/on-screen', expect.objectContaining({ method: 'POST' }))
    return { answer, fail }
  }

  it('is rendered anew only once its request has been answered', async () => {
    const { answer } = await cachedPageShown()
    expect(refresh).not.toHaveBeenCalled()
    await act(async () => answer(response(204)))
    await flush()
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('is rendered anew all the same when the request fails', async () => {
    const { fail } = await cachedPageShown()
    await act(async () => fail(new TypeError('offline')))
    await flush()
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('does not wait long for an answer that does not come', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const { answer } = await cachedPageShown()
      expect(refresh).not.toHaveBeenCalled()
      await act(() => vi.advanceTimersByTimeAsync(ON_SCREEN_WAIT_MS))
      await flush()
      expect(refresh).toHaveBeenCalledTimes(1)
      await act(async () => answer(response(204)))
    } finally {
      vi.useRealTimers()
    }
  })

  it('waits as well for the request of a page opened while it waited, all under one limit', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const answers: ((reply: Response) => void)[] = []
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: unknown) => (String(input).endsWith('/on-screen') ? new Promise<Response>((resolve) => answers.push(resolve)) : response(200))),
      )
      const view = render(<SeenPages account="abc" />)
      await flush()
      const open = async (key: string, plan?: string) => {
        await act(async () => {
          window.dispatchEvent(new Event('next:shown-from-cache'))
          view.rerender(
            <>
              <SeenPages account="abc" />
              <OnScreen key={key} plan={plan} />
            </>,
          )
        })
        await flush()
      }
      // "Leben in Deutschland", then Today before the first answer.
      await open('lid')
      await open('today', 'shown')
      expect(answers).toHaveLength(2)
      await act(async () => answers[0]!(response(204)))
      await flush()
      expect(refresh).not.toHaveBeenCalled()
      await act(async () => answers[1]!(response(204)))
      await flush()
      expect(refresh).toHaveBeenCalledTimes(1)

      // Two that are not answered: the limit counts from the first wait, not anew for the second.
      await open('lid')
      await act(() => vi.advanceTimersByTimeAsync(ON_SCREEN_WAIT_MS - 1000))
      await open('today', 'other')
      await act(() => vi.advanceTimersByTimeAsync(1000))
      await flush()
      expect(refresh).toHaveBeenCalledTimes(2)
      await act(async () => answers.forEach((answer) => answer(response(204))))
    } finally {
      vi.useRealTimers()
    }
  })

  it('is rendered anew once more when, after the wait, its plan turns out not to be the stored one', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const { answer } = await cachedPageShown()
      await act(() => vi.advanceTimersByTimeAsync(ON_SCREEN_WAIT_MS))
      await flush()
      expect(refresh).toHaveBeenCalledTimes(1)
      await act(async () => answer(Response.json({ planDiffers: true })))
      await flush()
      expect(refresh).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })
})
