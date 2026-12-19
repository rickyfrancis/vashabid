import type { Theme } from './themes'

const themeFonts: Record<Theme, string[]> = {
  coded: ['atkinson-latin', 'space-grotesk-latin'],
  quiet: ['geist-latin'],
  'quiet-blue': ['geist-latin'],
  native: ['inter-latin'],
}

/**
 * The font files worth preloading for a theme: its own fonts, the wordmark's Newsreader (the logo is the same in every
 * theme) and, on a Bangla page, Noto Sans Bengali. A theme's other fonts are never requested.
 */
export function fontFilesFor(theme: Theme, locale: string): string[] {
  const files = [...themeFonts[theme], 'newsreader-latin']
  if (locale === 'bn') files.push('noto-sans-bengali-bengali')
  return files
}

export const fontUrl = (file: string) => `/fonts/${file}.woff2`
