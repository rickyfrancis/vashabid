// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { themeBootScript } from './boot-script'
import type { Theme } from './themes'

let dark = false
let listeners: Array<() => void> = []

beforeEach(() => {
  dark = false
  listeners = []
  document.head.innerHTML = '<meta name="theme-color" content="#F3F4F6">'
  document.documentElement.setAttribute('data-theme', 'coded')
  document.documentElement.removeAttribute('data-mode')
  document.cookie.split(';').forEach((c) => (document.cookie = `${c.split('=')[0]}=; max-age=0; path=/`))
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return dark
    },
    addEventListener: (_: string, fn: () => void) => listeners.push(fn),
  }))
})
afterEach(() => vi.unstubAllGlobals())

function run(mode: 'system' | 'light' | 'dark', theme: Theme = 'coded', syncCookies = false) {
  document.documentElement.setAttribute('data-theme', theme)
  document.documentElement.setAttribute('data-mode-pref', mode)
  new Function(themeBootScript({ theme, mode, textSize: 'normal' }, { syncCookies }))()
}

describe('the script that runs before first paint', () => {
  it('keeps a fixed mode', () => {
    run('dark')
    expect(document.documentElement.getAttribute('data-mode')).toBe('dark')
  })

  it('resolves System to what the device wants', () => {
    dark = true
    run('system')
    expect(document.documentElement.getAttribute('data-mode')).toBe('dark')
  })

  it('follows the device live while the choice is System', () => {
    run('system')
    expect(document.documentElement.getAttribute('data-mode')).toBe('light')
    dark = true
    listeners.forEach((fn) => fn())
    expect(document.documentElement.getAttribute('data-mode')).toBe('dark')
  })

  it('sets the colour of the browser bar for the theme and mode', () => {
    run('dark', 'native')
    expect(document.querySelector('meta[name=theme-color]')?.getAttribute('content')).toBe('#000000')
  })

  it('writes no cookie when nothing differs, so a visitor who chose nothing gets none', () => {
    run('dark', 'quiet', false)
    expect(document.cookie).toBe('')
  })

  it('writes the account’s choice to the cookies so the next page paints it', () => {
    run('dark', 'quiet', true)
    expect(document.cookie).toContain('vb-theme=quiet')
    expect(document.cookie).toContain('vb-mode=dark')
  })
})
