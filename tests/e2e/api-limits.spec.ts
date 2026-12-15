import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

import { hasBuild, send, startApp } from './support/app-server'

/**
 * The limits for API requests (#105) as the admin and visitors meet them. Which request gets what is tested over REST
 * (`src/lib/api-limits`).
 */
const ADMIN = { email: 'admin@vashabid.local', password: 'change-me-in-development' }

/** More than one request may read. */
const TAGS = 103

async function signInToAdmin(page: Page) {
  await page.goto('/admin/login')
  await page.getByLabel('Email').fill(ADMIN.email)
  await page.getByLabel('Password').fill(ADMIN.password)
  await page.getByRole('button', { name: 'Login' }).click()
  await expect(page).toHaveURL(/\/admin$/)
}

async function total(request: APIRequestContext, query: string) {
  return (await (await request.get(`/api/${query}&limit=1&depth=0`)).json()).totalDocs as number
}

test('the word picker of an example finds words beyond its first page', async ({ page }) => {
  await signInToAdmin(page)
  // The picker loads ten words at a time, in the order of the word list.
  expect(await total(page.request, 'words?draft=true')).toBeGreaterThan(20)
  await page.goto('/admin/collections/examples/create')
  const picker = page.locator('#field-word')
  const options = picker.locator('.rs__option')

  await picker.locator('.rs__control').click()
  await expect(options.first()).toBeVisible()
  await expect(options.filter({ hasText: /^gehen$/ })).toHaveCount(0)

  // Scrolled to its end, the list goes on.
  const firstPage = await options.count()
  await options.last().hover()
  await expect
    .poll(async () => {
      await page.mouse.wheel(0, 400)
      return options.count()
    })
    .toBeGreaterThan(firstPage)

  await picker.locator('input').first().fill('gehen')
  await options.filter({ hasText: /^gehen$/ }).click()
  await expect(picker.locator('.rs__single-value')).toContainText('gehen')
  // The second picker reads the meanings of that word.
  await expect(page.locator('.meaning-picker option').nth(1)).toBeAttached()
})

test('the admin shows its largest page, and deletes a selection larger than that', async ({ page }) => {
  test.slow()
  await signInToAdmin(page)
  const run = `Sammelprobe ${Date.now()}`
  const made = `topic-tags?where[name][like]=${encodeURIComponent(run)}`
  for (let number = 1; number <= TAGS; number += 1) {
    const created = await page.request.post('/api/topic-tags?depth=0', {
      data: { _status: 'published', english: { description: 'A tag' }, name: `${run} ${number}`, sortOrder: 900 },
    })
    expect(created.status()).toBe(201)
  }

  try {
    await page.goto(`/admin/collections/topic-tags?limit=10&search=${encodeURIComponent(run)}`)
    const rows = page.locator('table tbody tr')
    await expect(rows).toHaveCount(10)
    await page.locator('.per-page button').first().click()
    await page.getByRole('button', { exact: true, name: '100' }).click()
    await expect(rows).toHaveCount(100)

    await page.locator('#select-all').check()
    await page.getByRole('button', { name: `Select all (${TAGS})` }).click()
    await page.locator('.list-selection').getByRole('button', { name: 'Delete' }).click()
    await page.getByRole('button', { name: 'Confirm' }).click()

    await expect(page.getByText(`Deleted ${TAGS} Topic Tags successfully.`)).toBeVisible({ timeout: 30_000 })
    expect(await total(page.request, made)).toBe(0)
  } finally {
    await page.request.delete(`/api/${made}`)
  }
})

test.describe('with a limit of three requests', () => {
  test.skip(!hasBuild && !process.env.CI, 'needs the production build: run `pnpm build` first')

  test('a visitor gets a 429 over the API, and the site as before', async () => {
    const app = await startApp({ API_RATE_LIMIT: '3', API_RATE_LIMIT_WINDOW_MS: '600000' })

    try {
      for (let sent = 0; sent < 3; sent += 1) expect((await send(app.port, '/api/words?limit=1')).status).toBe(200)
      const refused = await send(app.port, '/api/words?limit=1')

      expect(refused.status).toBe(429)
      expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0)
      for (const path of ['/en/words', '/en/words/gehen', '/en/grammar', '/bn/scenarios']) {
        expect({ path, status: (await send(app.port, path)).status }).toEqual({ path, status: 200 })
      }
    } finally {
      await app.stop()
    }
  })
})
