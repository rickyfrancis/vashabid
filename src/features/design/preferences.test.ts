import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readPalette } from './palette'
import {
  designCookies,
  parseDesignPreferences,
  resolveDesignPreferences,
  themeBarColour,
  themeFlags,
} from './preferences'
import { themeModes, themes } from './themes'

const css = readFileSync('src/styles/design-tokens.css', 'utf8')
const cookies = (values: Record<string, string>) => (name: string) => values[name]

describe('parseDesignPreferences', () => {
  it('defaults to Coded, System and normal text', () => {
    expect(parseDesignPreferences(cookies({}))).toEqual({ theme: 'coded', mode: 'system', textSize: 'normal' })
  })

  it('reads the three cookies', () => {
    expect(
      parseDesignPreferences(cookies({ 'vb-theme': 'native', 'vb-mode': 'dark', 'vb-text': 'larger' })),
    ).toEqual({ theme: 'native', mode: 'dark', textSize: 'larger' })
  })

  it('ignores a value nobody offers', () => {
    expect(parseDesignPreferences(cookies({ 'vb-theme': 'neon', 'vb-mode': 'sepia', 'vb-text': 'huge' }))).toEqual({
      theme: 'coded',
      mode: 'system',
      textSize: 'normal',
    })
  })
})

describe('resolveDesignPreferences', () => {
  const fromCookie = { theme: 'quiet', mode: 'dark', textSize: 'large' } as const

  it('takes the cookie for a visitor', () => {
    expect(resolveDesignPreferences(fromCookie, null)).toEqual(fromCookie)
  })

  it('lets the account win once it holds a choice', () => {
    expect(resolveDesignPreferences(fromCookie, { theme: 'native', mode: 'light', textSize: 'normal' })).toEqual({
      theme: 'native',
      mode: 'light',
      textSize: 'normal',
    })
  })

  it('falls back to the cookie for a field the account has not set', () => {
    expect(resolveDesignPreferences(fromCookie, { theme: 'native', mode: null, textSize: null })).toEqual({
      theme: 'native',
      mode: 'dark',
      textSize: 'large',
    })
  })
})

describe('designCookies', () => {
  it('lists the three cookies for a choice, kept for a year', () => {
    expect(designCookies({ theme: 'quiet', mode: 'system', textSize: 'normal' })).toEqual([
      { name: 'vb-theme', value: 'quiet', maxAge: 31_536_000 },
      { name: 'vb-mode', value: 'system', maxAge: 31_536_000 },
      { name: 'vb-text', value: 'normal', maxAge: 31_536_000 },
    ])
  })
})

describe('the tokens mirror the TypeScript source of truth', () => {
  function flag(theme: (typeof themes)[number], name: string) {
    const value = readPalette(css, theme, 'light').raw(name)
    return value
  }

  for (const theme of themes) {
    it(`${theme}: title and dialog style`, () => {
      expect(flag(theme, '--flag-title-style')).toBe(themeFlags[theme].titleStyle)
      expect(flag(theme, '--flag-dialog-style')).toBe(themeFlags[theme].dialogStyle)
    })

    for (const mode of themeModes) {
      it(`${theme} · ${mode}: the theme-color of the browser bar`, () => {
        expect(readPalette(css, theme, mode).color('theme-bar').toLowerCase()).toBe(
          themeBarColour(theme, mode).toLowerCase(),
        )
      })
    }
  }
})
