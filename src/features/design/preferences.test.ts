import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readPalette } from './palette'
import {
  cookiesDiffer,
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

  it('never lets the cookie of the browser’s previous person reach an account: a field not set is the default', () => {
    expect(resolveDesignPreferences(fromCookie, { theme: 'native', mode: null, textSize: null })).toEqual({
      theme: 'native',
      mode: 'system',
      textSize: 'normal',
    })
    expect(resolveDesignPreferences(fromCookie, { theme: null, mode: null, textSize: null })).toEqual({
      theme: 'coded',
      mode: 'system',
      textSize: 'normal',
    })
  })
})

describe('cookiesDiffer', () => {
  const same = { theme: 'quiet', mode: 'dark', textSize: 'large' } as const
  it('is false for a visitor, who owns the cookies', () => {
    expect(cookiesDiffer(same, { theme: 'native', mode: 'dark', textSize: 'large' }, false)).toBe(false)
  })
  it('is true for an account whose look is not what the cookies say', () => {
    expect(cookiesDiffer(same, { theme: 'native', mode: 'dark', textSize: 'large' }, true)).toBe(true)
  })
  it('is false once they agree', () => {
    expect(cookiesDiffer(same, same, true)).toBe(false)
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

describe('the palettes and today’s interface', () => {
  it('no palette block sets color-scheme: it would give old pages dark scrollbars and native controls', () => {
    expect(css).not.toMatch(/(^|[;{\s])color-scheme\s*:/m)
  })
})
