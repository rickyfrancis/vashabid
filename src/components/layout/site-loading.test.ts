import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { describe, expect, test } from 'vitest'

const SITE = 'app/(frontend)/[locale]'
const pages = readdirSync(SITE, { recursive: true })
  .map(String)
  .filter((file) => file.endsWith('page.tsx') && !file.includes('[...rest]'))

/** The folder of the nearest loading state at or above a page's; null for none. */
function loadingOf(page: string): null | string {
  for (let folder = dirname(page); ; folder = dirname(folder)) {
    if (existsSync(join(SITE, folder, 'loading.tsx'))) return folder
    if (folder === '.') return null
  }
}

/**
 * A loading state answers 200 before the page below it does (#166): a page that may find nothing, and say "Page not
 * found", answers 404 only when no loading state is above it, or when a layout beside that loading state decides first.
 */
describe('a page that may find nothing', () => {
  test.each(pages.filter((page) => readFileSync(join(SITE, page), 'utf8').includes('notFound(')))('%s answers 404 for it', (page) => {
    const loading = loadingOf(page)
    expect(loading === null || existsSync(join(SITE, loading, 'layout.tsx')), `loading state in ${loading} without a layout beside it`).toBe(true)
  })
})
