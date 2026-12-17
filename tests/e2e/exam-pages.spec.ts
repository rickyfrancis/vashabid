import { readFileSync } from 'node:fs'

import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'

/** The exam pages (#136): two people with one phone, and nobody else. */
test.use({ viewport: { height: 740, width: 360 } })

const password = 'a-long-enough-password'

async function asAdmin<T>(browser: Browser, work: (request: APIRequestContext) => Promise<T>): Promise<T> {
  const context = await browser.newContext()
  try {
    const signedIn = await context.request.post('/api/users/login', { data: { email: 'admin@vashabid.local', password: 'change-me-in-development' } })
    expect(signedIn.ok()).toBe(true)
    return await work(context.request)
  } finally {
    await context.close()
  }
}

/** An account of its own for a test, with these features. */
async function account(browser: Browser, name: string, features: string[]) {
  const email = `${name}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  await asAdmin(browser, async (request) => {
    const created = await request.post('/api/users', {
      data: { accountStatus: 'active', displayName: 'Exam learner', email, features, password, role: 'learner', supportMode: 'en', uiLocale: 'en' },
    })
    expect(created.status()).toBe(201)
  })
  return email
}

async function signIn(page: Page, email: string, next = '') {
  await page.goto(`/en/login${next}`)
  await page.locator('input[name=email]').fill(email)
  await page.locator('input[name=password]').fill(password)
  await page.getByTestId('login-submit').click()
}

/** The example's speaking tasks of parts 1 and 3 belong to its practice exam, so a test brings copies for practice. */
async function speakingTasks(request: APIRequestContext): Promise<number[]> {
  const ids: number[] = []
  for (const part of [1, 3]) {
    const { key, points, ...task } = JSON.parse(readFileSync(`src/lib/exam-import/example/tasks/beispiel-sprechen-${part}.json`, 'utf8'))
    expect(key).toBeTruthy()
    const created = await request.post('/api/exam-tasks', {
      data: { ...task, _status: 'published', points: points.map((text: string) => ({ text })), pool: 'practice' },
    })
    expect(created.status(), await created.text()).toBe(201)
    ids.push((await created.json()).doc.id)
  }
  return ids
}

/** Nothing sticks out to the side of a narrow phone. */
async function fitsTheScreen(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
}

test('two people do a speaking task of each part on one phone', async ({ browser, page }) => {
  const ids = await asAdmin(browser, speakingTasks)
  try {
    await signIn(page, await account(browser, 'exam-speaking', ['exam']))
    await expect(page).toHaveURL(/\/en\/exam$/)
    await page.getByRole('navigation', { name: 'Exam practice' }).getByRole('link', { name: 'Practise' }).click()
    await expect(page.getByRole('heading', { name: 'Speaking for two' })).toBeVisible()
    await fitsTheScreen(page)

    for (const [part, steps] of [[1, 4], [2, 4], [3, 1]] as const) {
      await page.goto('/en/exam/practise')
      await page.getByRole('link', { name: `Start: Sprechen Teil ${part}` }).click()
      await page.getByLabel('Name of A').fill('Mina')
      await fitsTheScreen(page)
      await page.screenshot({ path: `test-results/speaking-${part}-setup.png` })
      await page.getByRole('button', { exact: true, name: 'Begin' }).click()
      await page.getByRole('button', { name: 'Start the time' }).click()
      await expect(page.getByRole('timer')).not.toHaveText(/^(1:00|1:30|6:00)$/)
      await page.getByRole('button', { name: 'Pause' }).click()
      await page.getByRole('button', { name: 'Show possible answers' }).click()
      await expect(page.getByRole('region', { name: 'Possible answers' })).toBeVisible()
      await fitsTheScreen(page)
      await page.screenshot({ fullPage: true, path: `test-results/speaking-${part}-step.png` })
      for (let step = 1; step < steps; step += 1) await page.getByRole('button', { exact: true, name: 'Next' }).click()
      await page.getByRole('button', { name: 'Finish' }).click()
      await expect(page.getByText('It is noted as done for today.')).toBeVisible()
    }
    await page.getByRole('link', { name: 'Back to Practise' }).click()
    await expect(page.getByText('Done once').first()).toBeAttached()
  } finally {
    await asAdmin(browser, async (request) => {
      for (const id of ids) await request.delete(`/api/exam-tasks/${id}`)
    })
  }
})
