import { existsSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { describe, expect, test } from 'vitest'

const AREA = 'app/(frontend)/[locale]/exams/dtz-b1'
const files = readdirSync(AREA, { recursive: true }).map(String)
const pages = files.filter((file) => file.endsWith('page.tsx') && !file.includes('[...rest]'))

/** The folder of the nearest loading state at or above a page's, inside the exam area; null for none. */
function loadingOf(page: string): null | string {
  for (let folder = dirname(page); ; folder = dirname(folder)) {
    if (existsSync(join(AREA, folder, 'loading.tsx'))) return folder
    if (folder === '.') return null
  }
}

/**
 * The exam area's loading states (#166): every page has one, so that it does not jump while it loads, and each sits
 * beside a layout that decides first whether there is the page, so that a missing one still answers 404.
 */
describe('the loading states of the exam area', () => {
  test.each(pages)('%s has a loading state', (page) => {
    expect(loadingOf(page)).not.toBeNull()
  })

  test.each(files.filter((file) => file.endsWith('loading.tsx')))('%s has a layout beside it that decides first', (loading) => {
    expect(existsSync(join(AREA, dirname(loading), 'layout.tsx'))).toBe(true)
  })
})
