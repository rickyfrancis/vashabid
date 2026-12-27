import { readFileSync } from 'node:fs'

import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import { removeExamTask } from './support/exam-data'

/**
 * Exam pages do not jump while they load (#166): on a cold load the cumulative layout shift stays below 0.05, on a phone
 * and on a laptop, for an overview and for a task.
 */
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

let reading: number
let listening: number
test.beforeAll(async ({ browser }) => {
  await asAdmin(browser, async (request) => {
    const { items, key, ...task } = JSON.parse(readFileSync('src/lib/exam-import/example/tasks/beispiel-lesen-4.json', 'utf8'))
    expect(key).toBeTruthy()
    const created = await request.post('/api/exam-tasks', {
      data: { ...task, _status: 'published', items: items.map(({ options, ...item }: { options?: string[] }) => ({ ...item, ...(options ? { options: options.map((text) => ({ text })) } : {}) })), pool: 'practice' },
    })
    expect(created.status(), await created.text()).toBe(201)
    reading = (await created.json()).doc.id
    const [seeded] = (await (await request.get('/api/exam-tasks?depth=0&where[importKey][equals]=beispiel-hoeren-1')).json()).docs
    expect(seeded, 'beispiel-hoeren-1 is seeded').toBeTruthy()
    listening = seeded.id
  })
})
test.afterAll(async ({ browser }) => {
  await asAdmin(browser, (request) => removeExamTask(request, reading))
})

async function signIn(browser: Browser, page: Page) {
  const email = `exam-loading-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  await asAdmin(browser, async (request) => {
    const created = await request.post('/api/users', {
      data: { accountStatus: 'active', displayName: 'Exam learner', email, exams: ['dtz-b1', 'lid'], features: [], startPage: 'dtz-b1', password, role: 'learner', supportMode: 'en', uiLocale: 'en' },
    })
    expect(created.status()).toBe(201)
  })
  await page.goto('/en/login')
  await page.locator('input[name=email]').fill(email)
  await page.locator('input[name=password]').fill(password)
  await page.getByTestId('login-submit').click()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1$/)
}

/** The layout shift of a cold load of the page, as the browser reports it, until the page has been still for a while. */
async function layoutShiftOf(browser: Browser, page: Page, path: string): Promise<number> {
  const cold = await browser.newPage({ storageState: await page.context().storageState(), viewport: page.viewportSize() })
  try {
    await cold.addInitScript(() => {
      ;(window as unknown as { layoutShift: number }).layoutShift = 0
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as (PerformanceEntry & { hadRecentInput: boolean; value: number })[]) {
          if (!entry.hadRecentInput) (window as unknown as { layoutShift: number }).layoutShift += entry.value
        }
      }).observe({ buffered: true, type: 'layout-shift' })
    })
    await cold.goto(path, { waitUntil: 'networkidle' })
    await cold.waitForTimeout(1000)
    return await cold.evaluate(() => (window as unknown as { layoutShift: number }).layoutShift)
  } finally {
    await cold.close()
  }
}

for (const viewport of [{ height: 740, width: 360 }, { height: 800, width: 1280 }]) {
  test(`exam pages do not jump while they load at ${viewport.width}px`, async ({ browser, page }) => {
    test.slow()
    await page.setViewportSize(viewport)
    await signIn(browser, page)
    for (const path of ['/en/exams/dtz-b1', '/en/exams/dtz-b1/practise', `/en/exams/dtz-b1/practise/reading/${reading}`, `/en/exams/dtz-b1/practise/listening/${listening}`, '/en/exams/lid/quiz/staat']) {
      expect(await layoutShiftOf(browser, page, path), path).toBeLessThan(0.05)
    }
  })
}
