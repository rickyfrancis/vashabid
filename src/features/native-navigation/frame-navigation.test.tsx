// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import type { ReactElement } from 'react'

const h = vi.hoisted(() => ({
  path: { current: '/exams/dtz-b1' },
  prefetch: vi.fn(),
}))

vi.mock('@/features/i18n/navigation', () => ({
  useRouter: () => ({ prefetch: h.prefetch }),
  usePathname: () => h.path.current,
}))

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}))

const TABS = ['/exams/dtz-b1', '/exams/dtz-b1/practise', '/shadowing']

type FrameNavigationProps = { tabs: string[] }
type FrameNavigation = (props: FrameNavigationProps) => ReactElement | null

async function loadFrameNavigation(): Promise<FrameNavigation> {
  vi.resetModules()
  const mod = (await import('./frame-navigation')) as {
    FrameNavigation?: FrameNavigation
    default?: FrameNavigation
  }
  return (mod.FrameNavigation ?? mod.default) as FrameNavigation
}

function setVisible(state: DocumentVisibilityState): void {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => state,
  })
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

function makeLink(
  href: string,
  options: { preventDefault?: boolean; own?: boolean } = {},
): HTMLAnchorElement {
  const a = document.createElement('a')
  a.setAttribute('href', href)
  a.textContent = 'link'
  if (options.own) a.setAttribute('data-busy-own', '')
  if (options.preventDefault) {
    a.addEventListener('click', (event) => event.preventDefault())
  }
  document.body.appendChild(a)
  return a
}

describe('FrameNavigation', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    h.path.current = '/exams/dtz-b1'
    h.prefetch.mockReset()
    Object.defineProperty(document, 'readyState', {
      configurable: true,
      get: () => 'complete',
    })
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    })
  })

  afterEach(() => {
    cleanup()
    document.body.innerHTML = ''
    delete (window as unknown as Record<string, unknown>).__NEXT_KEEP_SCREEN
    vi.useRealTimers()
  })

  it('never fetches ahead a page that is always fresh: its render may write (#216)', async () => {
    h.path.current = '/exams/lid'
    const FrameNavigation = await loadFrameNavigation()

    render(<FrameNavigation tabs={['/exams/lid/cards', '/exams/dtz-b1']} />)
    await act(async () => {
      vi.advanceTimersByTime(2000)
    })

    expect(h.prefetch.mock.calls.map(([href]) => href)).toEqual(['/exams/dtz-b1'])
  })

  it('prefetches every tab except the current path and /shadowing once the document is idle', async () => {
    h.path.current = '/exams/dtz-b1/practise'
    const FrameNavigation = await loadFrameNavigation()

    render(<FrameNavigation tabs={TABS} />)

    expect(h.prefetch).not.toHaveBeenCalled()

    await act(async () => {
      vi.advanceTimersByTime(2000)
    })

    expect(h.prefetch).toHaveBeenCalledTimes(1)
    expect(h.prefetch).toHaveBeenCalledWith('/exams/dtz-b1', { kind: 'full' })
    expect(h.prefetch).not.toHaveBeenCalledWith('/exams/dtz-b1/practise', {
      kind: 'full',
    })
    expect(h.prefetch).not.toHaveBeenCalledWith('/shadowing', {
      kind: 'full',
    })
  })

  it('does not prefetch again on a remount within 5 minutes, but does after 5 minutes plus a visibility change', async () => {
    h.path.current = '/exams/dtz-b1/practise'
    const FrameNavigation = await loadFrameNavigation()

    const first = render(<FrameNavigation tabs={TABS} />)
    await act(async () => {
      vi.advanceTimersByTime(2000)
    })
    expect(h.prefetch).toHaveBeenCalledTimes(1)

    first.unmount()
    render(<FrameNavigation tabs={TABS} />)
    await act(async () => {
      vi.advanceTimersByTime(2000)
    })
    expect(h.prefetch).toHaveBeenCalledTimes(1)

    await act(async () => {
      vi.advanceTimersByTime(5 * 60 * 1000)
    })
    expect(h.prefetch).toHaveBeenCalledTimes(1)

    setVisible('hidden')
    expect(h.prefetch).toHaveBeenCalledTimes(1)

    setVisible('visible')
    await act(async () => {
      vi.advanceTimersByTime(2000)
    })

    expect(h.prefetch).toHaveBeenCalledTimes(2)
    expect(h.prefetch).toHaveBeenLastCalledWith('/exams/dtz-b1', { kind: 'full' })
  })

  it('flags the window as keep-screen while idle and clears it on unmount', async () => {
    const FrameNavigation = await loadFrameNavigation()

    const view = render(<FrameNavigation tabs={TABS} />)
    await act(async () => {
      vi.advanceTimersByTime(2000)
    })

    expect(
      (window as unknown as { __NEXT_KEEP_SCREEN?: boolean })
        .__NEXT_KEEP_SCREEN,
    ).toBe(true)

    view.unmount()

    expect(
      (window as unknown as { __NEXT_KEEP_SCREEN?: boolean })
        .__NEXT_KEEP_SCREEN,
    ).toBe(false)
  })

  it('marks a navigation link as busy until the pathname changes', async () => {
    h.path.current = '/exams/dtz-b1'
    const FrameNavigation = await loadFrameNavigation()

    const view = render(<FrameNavigation tabs={TABS} />)
    await act(async () => {
      vi.advanceTimersByTime(2000)
    })

    const link = makeLink('/x', { preventDefault: true })
    expect(link.hasAttribute('data-busy')).toBe(false)

    fireEvent.click(link)
    expect(link.hasAttribute('data-busy')).toBe(true)

    h.path.current = '/x'
    view.rerender(<FrameNavigation tabs={TABS} />)

    expect(link.hasAttribute('data-busy')).toBe(false)
  })

  it('does not mark a link whose default was not prevented', async () => {
    const FrameNavigation = await loadFrameNavigation()
    render(<FrameNavigation tabs={TABS} />)

    const link = makeLink('/x')
    fireEvent.click(link)

    expect(link.hasAttribute('data-busy')).toBe(false)
  })

  it('does not mark a link pointing at the current url', async () => {
    const FrameNavigation = await loadFrameNavigation()
    render(<FrameNavigation tabs={TABS} />)

    const link = makeLink(window.location.pathname, { preventDefault: true })
    fireEvent.click(link)

    expect(link.hasAttribute('data-busy')).toBe(false)
  })

  it('does not mark a link that owns its busy state', async () => {
    const FrameNavigation = await loadFrameNavigation()
    render(<FrameNavigation tabs={TABS} />)

    const link = makeLink('/x', { preventDefault: true, own: true })
    fireEvent.click(link)

    expect(link.hasAttribute('data-busy')).toBe(false)
  })

  it('takes the busy mark off a step that never arrives, on popstate', async () => {
    const FrameNavigation = await loadFrameNavigation()
    render(<FrameNavigation tabs={TABS} />)
    const link = makeLink('/exams/dtz-b1/practise', { preventDefault: true })
    fireEvent.click(link)
    expect(link.hasAttribute('data-busy')).toBe(true)
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(link.hasAttribute('data-busy')).toBe(false)
  })

  it('takes the busy mark off a step that never arrives, once the browser is offline', async () => {
    const FrameNavigation = await loadFrameNavigation()
    render(<FrameNavigation tabs={TABS} />)
    const link = makeLink('/exams/dtz-b1/practise', { preventDefault: true })
    fireEvent.click(link)
    expect(link.hasAttribute('data-busy')).toBe(true)
    window.dispatchEvent(new Event('offline'))
    expect(link.hasAttribute('data-busy')).toBe(false)
  })

  it('takes the busy mark off a step that never arrives, after 10 s without arriving', async () => {
    const FrameNavigation = await loadFrameNavigation()
    render(<FrameNavigation tabs={TABS} />)
    const link = makeLink('/exams/dtz-b1/practise', { preventDefault: true })
    fireEvent.click(link)
    expect(link.hasAttribute('data-busy')).toBe(true)
    act(() => vi.advanceTimersByTime(10_000))
    expect(link.hasAttribute('data-busy')).toBe(false)
  })

  it('marks only the link tapped last', async () => {
    const FrameNavigation = await loadFrameNavigation()
    render(<FrameNavigation tabs={TABS} />)
    const first = makeLink('/exams/dtz-b1/practise', { preventDefault: true })
    const second = makeLink('/exams/dtz-b1/results', { preventDefault: true })
    fireEvent.click(first)
    fireEvent.click(second)
    expect(first.hasAttribute('data-busy')).toBe(false)
    expect(second.hasAttribute('data-busy')).toBe(true)
  })

  it('fetches the tabs ahead again on the next step once the record is emptied', async () => {
    const FrameNavigation = await loadFrameNavigation()
    const { fetchedAhead } = await import('./fetched-ahead')
    const view = render(<FrameNavigation tabs={TABS} />)
    act(() => vi.advanceTimersByTime(3_000))
    expect(h.prefetch).toHaveBeenCalledTimes(1)
    fetchedAhead.clear()
    h.path.current = '/exams/dtz-b1/results'
    view.rerender(<FrameNavigation tabs={TABS} />)
    act(() => vi.advanceTimersByTime(3_000))
    expect(h.prefetch.mock.calls.map(([href]) => href).slice(1)).toEqual(['/exams/dtz-b1', '/exams/dtz-b1/practise'])
  })
})
