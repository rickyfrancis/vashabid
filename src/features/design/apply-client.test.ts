// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyDesign, preloadThemeFonts } from './apply-client'

let dark = false
const load = vi.fn(async () => [])

beforeEach(() => {
  dark = false
  load.mockClear()
  document.head.innerHTML = '<meta name="theme-color" content="#F3F4F6">'
  const html = document.documentElement
  html.setAttribute('data-theme', 'coded')
  html.setAttribute('data-mode', 'light')
  html.setAttribute('lang', 'en')
  vi.stubGlobal('matchMedia', () => ({ get matches() { return dark }, addEventListener() {} }))
  Object.defineProperty(document, 'fonts', { configurable: true, value: { load } })
})
afterEach(() => vi.unstubAllGlobals())

describe('applyDesign', () => {
  it('swaps the attributes the tokens hang on, without touching the page', async () => {
    const button = document.createElement('button')
    document.body.append(button)
    button.focus()
    await applyDesign({ theme: 'native', mode: 'dark', textSize: 'large' })
    const html = document.documentElement
    expect(html.getAttribute('data-theme')).toBe('native')
    expect(html.getAttribute('data-mode')).toBe('dark')
    expect(html.getAttribute('data-mode-pref')).toBe('dark')
    expect(html.getAttribute('data-text-size')).toBe('large')
    expect(html.getAttribute('data-dialog-style')).toBe('alert')
    expect(html.getAttribute('data-title-style')).toBe('large')
    expect(document.activeElement).toBe(button)
  })

  it('resolves System to the device', async () => {
    dark = true
    await applyDesign({ theme: 'quiet', mode: 'system', textSize: 'normal' })
    expect(document.documentElement.getAttribute('data-mode')).toBe('dark')
    expect(document.documentElement.getAttribute('data-mode-pref')).toBe('system')
  })

  it('colours the browser bar', async () => {
    await applyDesign({ theme: 'quiet-blue', mode: 'dark', textSize: 'normal' })
    expect(document.querySelector('meta[name=theme-color]')?.getAttribute('content')).toBe('#111821')
  })

  it('waits for the new theme’s fonts before it swaps, so text reflows once', async () => {
    let release: () => void = () => {}
    load.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve([]) }))
    const done = applyDesign({ theme: 'native', mode: 'light', textSize: 'normal' })
    await Promise.resolve()
    expect(document.documentElement.getAttribute('data-theme')).toBe('coded')
    release()
    await done
    expect(document.documentElement.getAttribute('data-theme')).toBe('native')
    expect(load).toHaveBeenCalledWith('16px "Inter DS"')
  })

  it('does not wait for ever for a font that does not come', async () => {
    vi.useFakeTimers()
    load.mockImplementationOnce(() => new Promise(() => {}))
    const done = applyDesign({ theme: 'quiet', mode: 'light', textSize: 'normal' })
    await vi.advanceTimersByTimeAsync(1600)
    await done
    expect(document.documentElement.getAttribute('data-theme')).toBe('quiet')
    vi.useRealTimers()
  })

  it('also waits for the display font, so text reflows once and not twice', async () => {
    await applyDesign({ theme: 'coded', mode: 'light', textSize: 'normal' }) // no change, nothing loaded
    load.mockClear()
    await applyDesign({ theme: 'quiet', mode: 'light', textSize: 'normal' })
    expect(load).toHaveBeenCalledWith('16px "Geist DS"')
    expect(load).toHaveBeenCalledWith('16px "Newsreader DS"')
  })

  it('applies only the latest choice: an earlier one whose fonts are slower must not overtake it', async () => {
    const releases: Array<() => void> = []
    load.mockImplementation(() => new Promise((resolve) => { releases.push(() => resolve([])) }))
    const first = applyDesign({ theme: 'native', mode: 'light', textSize: 'normal' })
    const second = applyDesign({ theme: 'quiet', mode: 'light', textSize: 'normal' })
    releases.reverse().forEach((release) => release()) // the later choice's fonts arrive first
    expect(await second).toBe(true)
    expect(await first).toBe(false)
    expect(document.documentElement.getAttribute('data-theme')).toBe('quiet')
    load.mockImplementation(async () => [])
  })

  it('says it was applied when nothing overtook it', async () => {
    expect(await applyDesign({ theme: 'coded', mode: 'dark', textSize: 'normal' })).toBe(true)
  })

  it('does not wait when the theme does not change', async () => {
    await applyDesign({ theme: 'coded', mode: 'dark', textSize: 'normal' })
    expect(load).not.toHaveBeenCalled()
  })
})

describe('preloadThemeFonts', () => {
  it('asks the browser for the files of a theme once', () => {
    preloadThemeFonts('native')
    preloadThemeFonts('native')
    const links = [...document.head.querySelectorAll('link[rel=preload][as=font]')].map((l) => l.getAttribute('href'))
    expect(links).toEqual(['/fonts/inter-latin.woff2', '/fonts/newsreader-latin.woff2'])
  })
})
