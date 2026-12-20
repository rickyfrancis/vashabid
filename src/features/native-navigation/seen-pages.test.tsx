// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'

const { refresh, forget } = vi.hoisted(() => ({ refresh: vi.fn(), forget: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, forget }) }))

const { SeenPages } = await import('./seen-pages')

const response = (status: number) => ({ status, ok: status >= 200 && status < 300 }) as Response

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

  it('pings the manifest before refreshing', async () => {
    const { fetchMock } = await ping(async () => response(200))
    await shown()
    expect(fetchMock).toHaveBeenCalledWith('/manifest.webmanifest', {
      method: 'HEAD',
      cache: 'no-store',
    })
    expect(refresh).toHaveBeenCalledWith({ keepCache: true })
  })

  it('does not refresh when the manifest ping rejects', async () => {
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

  it('does not forget after a failed POST', async () => {
    await ping(async (init) => response(init?.method === 'HEAD' ? 200 : 500))
    await act(async () => {
      await window.fetch('/api/answers', { method: 'POST' })
    })
    expect(forget).not.toHaveBeenCalled()
  })

  it('does not forget after a rejected POST', async () => {
    await ping(async (init) => {
      if (init?.method === 'HEAD') return response(200)
      throw new Error('offline')
    })
    await act(async () => {
      await expect(window.fetch('/api/answers', { method: 'POST' })).rejects.toThrow('offline')
    })
    expect(forget).not.toHaveBeenCalled()
  })

  it('does not forget after a POST to another origin', async () => {
    await ping(async (init) => response(init?.method === 'HEAD' ? 200 : 200))
    await act(async () => {
      await window.fetch('https://example.com/api/answers', { method: 'POST' })
    })
    expect(forget).not.toHaveBeenCalled()
  })

  it('reloads the window when another account takes over', async () => {
    const reload = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async () => response(200)))
    render(<SeenPages account="abc" reload={reload} />)
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'vb-account', newValue: 'another-account' }))
    })
    expect(forget).toHaveBeenCalledTimes(1)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('only forgets when the account is cleared', async () => {
    const reload = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async () => response(200)))
    render(<SeenPages account="abc" reload={reload} />)
    await flush()
    await act(async () => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'vb-account', newValue: 'none' }),
      )
    })
    await flush()
    expect(forget).toHaveBeenCalledTimes(1)
    expect(reload).not.toHaveBeenCalled()
  })

  it('does nothing when the same account stays signed in', async () => {
    const reload = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async () => response(200)))
    render(<SeenPages account="abc" reload={reload} />)
    await flush()
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'vb-account', newValue: 'abc' }))
    })
    await flush()
    expect(reload).not.toHaveBeenCalled()
    expect(forget).not.toHaveBeenCalled()
  })
})
