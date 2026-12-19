import type { MetadataRoute } from 'next'

/** The ink blue of the logo (the tile of the app icon). */
export const THEME_COLOR = '#284a8a'
/** The paper white of the logo, behind the app while it opens. */
export const BACKGROUND_COLOR = '#fffefb'

/** The two names of a shortcut: Today is the start page, Practise the daily review. */
const SHORTCUTS = {
  bn: { practise: 'অনুশীলন', today: 'আজ' },
  en: { practise: 'Practise', today: 'Today' },
} as const

/**
 * The manifest that makes the site an app (#169). The start address is `/`: the server decides where a learner goes from
 * there, in their language. The shortcuts are named in the language the learner chose (`NEXT_LOCALE`).
 */
export function appManifest(locale: string = 'en'): MetadataRoute.Manifest {
  const words = locale === 'bn' ? SHORTCUTS.bn : SHORTCUTS.en
  return {
    background_color: BACKGROUND_COLOR,
    description: 'Learn German with explanations in English, Bangla, or both.',
    display: 'standalone',
    icons: [
      { purpose: 'any', sizes: '192x192', src: '/icons/icon-192.png', type: 'image/png' },
      { purpose: 'any', sizes: '512x512', src: '/icons/icon-512.png', type: 'image/png' },
      { purpose: 'maskable', sizes: '512x512', src: '/icons/icon-maskable-512.png', type: 'image/png' },
    ],
    id: '/',
    name: 'Vashabid',
    scope: '/',
    shortcuts: [
      { name: words.today, url: '/?source=shortcut' },
      { name: words.practise, url: '/review?source=shortcut' },
    ],
    short_name: 'Vashabid',
    start_url: '/',
    theme_color: THEME_COLOR,
  }
}
