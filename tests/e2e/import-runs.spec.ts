import { expect, test, type Page } from '@playwright/test'

async function signInToAdmin(page: Page) {
  await page.goto('/admin/login')
  await page.getByLabel('Email').fill('admin@vashabid.local')
  await page.getByLabel('Password').fill('change-me-in-development')
  await page.getByRole('button', { name: 'Login' }).click()
  await expect(page).toHaveURL(/\/admin$/)
}

interface Run {
  bundleDurationMs: null | number
  counts: { collection: string; durationMs: null | number }[]
  durationMs: number
  id: number
  prepareDurationMs: null | number
}

test("an admin sees how long the seed's import run took: reading the bundle, the load and each collection", async ({
  page,
}) => {
  await signInToAdmin(page)
  // The seed's run: the seed fixture, loaded as `pnpm import:worter:load` loads a bundle.
  const response = await page.request.get('/api/import-runs?sort=-startedAt&limit=1&depth=0')
  expect(response.status()).toBe(200)
  const [run] = (await response.json()).docs as Run[]
  expect(run.bundleDurationMs).toEqual(expect.any(Number))
  expect(run.prepareDurationMs).toBeNull()
  expect(run.counts.length).toBeGreaterThan(0)
  for (const count of run.counts) expect(count.durationMs, count.collection).toEqual(expect.any(Number))

  await page.goto(`/admin/collections/import-runs/${run.id}`)

  await expect(page.getByLabel('Load (ms)')).toHaveValue(String(run.durationMs))
  await expect(page.getByLabel('Bundle files (ms)')).toHaveValue(String(run.bundleDurationMs))
  await expect(page.getByLabel('Prepare (ms)')).toHaveValue('')
  const words = run.counts.findIndex((count) => count.collection === 'words')
  await expect(page.locator(`#field-counts__${words}__durationMs`)).toHaveValue(String(run.counts[words].durationMs))
})
