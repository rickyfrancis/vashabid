import { fontFilesFor, fontUrl } from './fonts'
import { themeBarColour, themeFlags, type DesignPreferences } from './preferences'
import type { Theme } from './themes'

/** The family a theme's body text is set in: loading it first means the swap changes the text once. */
const bodyFamily: Record<Theme, string> = {
  coded: 'Atkinson Hyperlegible Next DS',
  quiet: 'Geist DS',
  'quiet-blue': 'Geist DS',
  native: 'Inter DS',
}

/** The family its headings are set in. */
const displayFamily: Record<Theme, string> = {
  coded: 'Space Grotesk DS',
  quiet: 'Newsreader DS',
  'quiet-blue': 'Newsreader DS',
  native: 'Inter DS',
}

/** Counts the choices; only the latest one is applied. */
let latest = 0

const FONT_WAIT_MS = 1500

/**
 * Switches theme, mode and text size on the page that is open: only attributes change, so nothing re-renders and focus
 * and scroll stay. When the theme changes, its fonts are fetched first (at most 1.5 s), so the text reflows once. Resolves to false when a later choice overtook this one.
 */
export async function applyDesign(preferences: DesignPreferences): Promise<boolean> {
  const html = document.documentElement
  const mine = ++latest
  if (html.getAttribute('data-theme') !== preferences.theme) {
    preloadThemeFonts(preferences.theme)
    const families = [...new Set([bodyFamily[preferences.theme], displayFamily[preferences.theme]])]
    const waiting = families.map((family) => document.fonts?.load(`16px "${family}"`)).filter(Boolean)
    if (waiting.length > 0) {
      await Promise.race([
        Promise.all(waiting.map((loading) => loading.catch(() => []))),
        new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS)),
      ])
    }
  }
  // A later choice was made while the fonts were on their way: it wins, whatever order the fonts arrived in.
  if (mine !== latest) return false
  const mode =
    preferences.mode === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : preferences.mode
  html.setAttribute('data-theme', preferences.theme)
  html.setAttribute('data-mode', mode)
  html.setAttribute('data-mode-pref', preferences.mode)
  html.setAttribute('data-text-size', preferences.textSize)
  html.setAttribute('data-title-style', themeFlags[preferences.theme].titleStyle)
  html.setAttribute('data-dialog-style', themeFlags[preferences.theme].dialogStyle)
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', themeBarColour(preferences.theme, mode))
  return true
}

/** Fonts are requested ahead when a theme card is hovered or focused, so choosing it is instant. */
export function preloadThemeFonts(theme: Theme): void {
  const lang = document.documentElement.getAttribute('lang') ?? 'en'
  for (const file of fontFilesFor(theme, lang)) {
    const href = fontUrl(file)
    if (document.head.querySelector(`link[rel=preload][href="${href}"]`)) continue
    const link = document.createElement('link')
    link.setAttribute('rel', 'preload')
    link.setAttribute('as', 'font')
    link.setAttribute('type', 'font/woff2')
    link.setAttribute('crossorigin', 'anonymous')
    link.setAttribute('href', href)
    document.head.append(link)
  }
}
