import { readFileSync } from 'node:fs'

import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'

/** The exam area (#136): two people with one phone, and nobody else. */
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
  // Three tasks and one in Bangla, and nothing takes a tap in its first half second: it says so with `aria-disabled`,
  // which a click here waits for.
  test.slow()
  const ids = await asAdmin(browser, speakingTasks)
  try {
    await signIn(page, await account(browser, 'exam-speaking', ['exam']))
    await expect(page).toHaveURL(/\/en\/exam$/)
    await page.getByRole('navigation', { name: 'Exam practice' }).getByRole('link', { name: 'Practise' }).click()
    await expect(page.getByRole('heading', { name: 'Speaking for two' })).toBeVisible()
    await fitsTheScreen(page)
    // The page it leads to is loaded by its own address, or it would have no microphone.
    const loads = page.waitForResponse((response) => response.url().endsWith('/en/exam/voice-samples') && response.request().isNavigationRequest())
    await page.getByRole('link', { name: 'Go to the recordings' }).click()
    expect((await loads).headers()['permissions-policy']).toContain('microphone=(self)')
    await expect(page.getByRole('heading', { level: 1, name: 'Three short recordings' })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Exam practice' })).toBeVisible()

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
      for (let step = 2; step <= steps; step += 1) {
        // At once: the site scrolls smoothly, and a scroll that still runs would carry the new step out of view again.
        await page.evaluate(() => window.scrollTo({ behavior: 'instant', top: document.body.scrollHeight }))
        await page.getByRole('button', { exact: true, name: 'Next' }).click()
        await expect(page.getByText(`Step ${step} of ${steps}`)).toBeInViewport({ ratio: 1 })
        await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
      }
      await page.getByRole('button', { name: 'Finish' }).click()
      await expect(page.getByText('It is noted as done for today.')).toBeVisible()
    }
    await page.getByRole('link', { name: 'Back to Practise' }).click()
    await expect(page.getByText('Done on 1 day').first()).toBeAttached()

    // Bangla has the longer words: the screen has to hold them, on the last step too.
    await page.goto(`/bn/exam/practise/speaking/${ids[0]}`)
    await fitsTheScreen(page)
    await page.getByRole('button', { exact: true, name: 'শুরু করুন' }).click()
    for (let step = 1; step < 4; step += 1) {
      await fitsTheScreen(page)
      await page.getByRole('button', { exact: true, name: 'এরপর' }).click()
    }
    await page.getByRole('button', { name: 'সময় শুরু করুন' }).click()
    await fitsTheScreen(page)
    await page.getByRole('button', { name: 'থামুন' }).click()
    await fitsTheScreen(page)
    await page.screenshot({ path: 'test-results/speaking-bn.png' })
  } finally {
    await asAdmin(browser, async (request) => {
      for (const id of ids) await request.delete(`/api/exam-tasks/${id}`)
    })
  }
})

/** The day this many days from today, where the exam is. */
const dayFromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' })

test('a learner sets the exam date, ticks off the plan and enters the points of a practice exam', async ({ browser, page }) => {
  await signIn(page, await account(browser, 'exam-plan', ['exam']))
  await expect(page).toHaveURL(/\/en\/exam$/)
  await expect(page.getByText('Set the date of your exam to see how many days are left.')).toBeVisible()
  await page.getByLabel('Exam date').fill(dayFromNow(10))
  await page.getByLabel('Minutes a day').fill('5')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Enter a whole number from 10 to 600, or leave it empty.')).toBeVisible()
  await page.getByLabel('Minutes a day').fill('60')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('10 days until the exam')).toBeVisible()
  await expect(page.getByText(/of 60 minutes/)).toBeVisible()

  const first = page.getByRole('list', { name: 'Your plan for today' }).getByRole('checkbox').first()
  await first.check()
  await page.getByRole('checkbox', { name: /^Short day/ }).check()
  await expect(page.getByText(/of 30 minutes/)).toBeVisible()
  await page.reload()
  await expect(first).toBeChecked()
  await fitsTheScreen(page)
  await page.screenshot({ fullPage: true, path: 'test-results/exam-today.png' })

  await page.getByRole('navigation', { name: 'Exam practice' }).getByRole('link', { name: 'Results' }).click()
  await page.getByLabel(/^Listening and reading/).fill('30')
  await page.getByLabel(/^Writing/).fill('15')
  await page.getByLabel(/^Speaking/).fill('74,2')
  await page.getByLabel(/^Name/).fill('Satz 1')
  await page.getByRole('button', { name: 'Save points' }).click()
  await expect(page.getByText('Enter a number from 0 to 100, in steps of half a point.')).toBeVisible()
  await page.getByLabel(/^Speaking/).fill('74,5')
  await page.getByRole('button', { name: 'Save points' }).click()
  const paper = page.getByRole('article', { name: 'Satz 1' })
  await expect(paper.getByText('Overall result: A2')).toBeVisible()
  await expect(paper.getByText('Speaking: 0.5 points more, for B1')).toBeVisible()
  await fitsTheScreen(page)
  await page.screenshot({ fullPage: true, path: 'test-results/exam-results.png' })

  await paper.getByRole('button', { name: 'Correct: Satz 1' }).click()
  await paper.getByLabel(/^Speaking/).fill('75')
  await paper.getByRole('button', { name: 'Save points' }).click()
  await expect(paper.getByText('Overall result: B1')).toBeVisible()
  await paper.getByRole('button', { name: 'Delete: Satz 1' }).click()
  await paper.getByRole('button', { name: 'Yes, delete' }).click()
  await expect(paper).toHaveCount(0)
})

test('a learner who switched it off starts on the usual page, with a link to the exam area', async ({ browser, page }) => {
  const email = await account(browser, 'exam-switched-off', ['exam'])
  await signIn(page, email)
  await expect(page).toHaveURL(/\/en\/exam$/)
  await page.getByLabel('Go to Exam practice after signing in').uncheck()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible()

  await page.context().clearCookies()
  await signIn(page, email)
  await expect(page).toHaveURL(/\/en$/)
  await expect(page.locator('a[href="/en/exam"]').first()).toBeAttached()
})

test('an account without the feature finds no exam area and no link to it', async ({ browser, page }) => {
  await signIn(page, await account(browser, 'exam-without', []))
  await expect(page).toHaveURL(/\/en$/)
  await expect(page.locator('a[href*="/exam"]')).toHaveCount(0)
  for (const path of ['', '/practise', '/practise/speaking/1', '/results', '/voice-samples']) {
    expect((await page.goto(`/en/exam${path}`))?.status(), path).toBe(404)
    await expect(page.getByRole('heading', { name: 'Page not found' }), path).toBeVisible()
    await expect(page.getByRole('main').getByRole('link', { name: 'Go home' }), path).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Exam practice' }), path).toHaveCount(0)
  }
})

test('a missing exam task answers 404 and leads back to the exam overview (#166)', async ({ browser, page }) => {
  await signIn(page, await account(browser, 'exam-missing', ['exam']))
  await expect(page).toHaveURL(/\/en\/exam$/)
  for (const path of [
    'practise/listening/999999',
    'practise/listening/attempt/999999',
    'practise/reading/999999',
    'practise/reading/attempt/999999',
    'practise/writing/999999',
    'practise/speaking/999999',
    'practise/speaking/999999/record',
    'practise/dictation/999999',
    'lid/quiz/no-such-topic',
    'lid/test/999999',
    'mock/999999',
    'mock/999999/speaking',
    'mock/999999/speaking/1/record',
    'mock/forms/999999/marks',
    'words/no-such-topic',
    'no-such-page',
  ]) {
    const response = await page.goto(`/en/exam/${path}`)
    expect(response?.status(), path).toBe(404)
    await expect(page.getByRole('heading', { name: 'Page not found' }), path).toBeVisible()
    await expect(page.getByRole('main').getByRole('link', { name: 'Back to exam practice' }), path).toHaveAttribute('href', '/en/exam')
  }
})
