import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fontFilesFor } from './fonts'
import { themes } from './themes'

describe('the fonts a theme preloads', () => {
  it('preloads only the active theme’s fonts', () => {
    expect(fontFilesFor('coded', 'en')).toEqual(['atkinson-latin', 'space-grotesk-latin', 'newsreader-latin'])
    expect(fontFilesFor('native', 'en')).toEqual(['inter-latin', 'newsreader-latin'])
    expect(fontFilesFor('quiet', 'en')).toEqual(['geist-latin', 'newsreader-latin'])
    expect(fontFilesFor('quiet-blue', 'en')).toEqual(fontFilesFor('quiet', 'en'))
  })

  it('adds the Bangla file for Bangla pages in every theme', () => {
    for (const theme of themes) expect(fontFilesFor(theme, 'bn')).toContain('noto-sans-bengali-bengali')
    for (const theme of themes) expect(fontFilesFor(theme, 'en')).not.toContain('noto-sans-bengali-bengali')
  })

  it('names files that are shipped', () => {
    for (const theme of themes) for (const file of fontFilesFor(theme, 'bn')) expect(existsSync(`public/fonts/${file}.woff2`)).toBe(true)
  })
})
