import AxeBuilder from '@axe-core/playwright'
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'

/** The exam area's home screens in the new design (#174): off, they are today's pages; on, the same numbers in new clothes. */
const password = 'a-long-enough-password'
const themes = ['coded', 'quiet', 'quiet-blue', 'native'] as const
const modes = ['light', 'dark'] as const
const widths = [440, 1536, 2048] as const
const pages = ['/en/exam', '/en/exam/practise', '/en/exam/results'] as const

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

/** The preview switch of the exam area. */
const switchExam = (browser: Browser, on: boolean) =>
  asAdmin(browser, async (request) => {
    const saved = await request.post('/api/globals/design-preview', { data: { exam: on } })
    expect(saved.ok(), await saved.text()).toBe(true)
  })

async function account(browser: Browser) {
  const email = `exam-design-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  await asAdmin(browser, async (request) => {
    const created = await request.post('/api/users', {
      data: { accountStatus: 'active', displayName: 'Design learner', email, features: ['exam'], password, role: 'learner', supportMode: 'en', uiLocale: 'en' },
    })
    expect(created.status()).toBe(201)
  })
  return email
}

async function signIn(page: Page, email: string) {
  const response = await page.request.post('/api/users/login', { data: { email, password } })
  expect(response.ok()).toBe(true)
  return (await response.json()).user.id as number
}

const dayFromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' })

async function setExamProfile(page: Page) {
  await page.goto('/en/exam')
  await page.getByLabel('Exam date').fill(dayFromNow(10))
  await page.getByLabel('Minutes a day').fill('60')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('10 days until the exam')).toBeVisible()
}

/** What the old Today page says: the plan's entries with their minutes. */
async function oldPlan(page: Page) {
  const items = page.getByRole('list', { name: 'Your plan for today' }).getByRole('listitem')
  // The page streams in: counting at once would count nothing.
  await expect(items.first()).toBeVisible()
  return (await items.evaluateAll((lis) => lis.map((li) => `${li.querySelector('a')?.textContent?.trim()}|${li.querySelector(':scope > span:last-child')?.textContent?.match(/(\d+) min/)?.[1]}`))).sort()
}

/** The same on the new page: what is left and what is done. */
async function newPlan(page: Page) {
  const rows = page.locator('.ed-plan-row')
  await expect(rows.first()).toBeVisible()
  return (await rows.evaluateAll((lis) => lis.map((li) => `${li.querySelector('a')?.textContent?.trim().replace(/\d+ cards?.*$/, '')}|${li.querySelector('.ed-plan-min')?.textContent?.match(/(\d+) min/)?.[1]}`))).sort()
}

test.describe('Today, Practise and Progress in the new design (#174)', () => {
  test.afterAll(async ({ browser }) => {
    await switchExam(browser, false)
  })

  test('off, the pages are today’s; on, the same numbers show in the new design', async ({ browser, page }) => {
    test.slow()
    await switchExam(browser, false)
    await signIn(page, await account(browser))
    await setExamProfile(page)
    await expect(page.locator('.ds-root')).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Your plan for today' })).toBeVisible()
    for (const path of ['/en/exam/practise', '/en/exam/results']) {
      await page.goto(path)
      await expect(page.locator('.ds-root')).toHaveCount(0)
    }
    await page.goto('/en/exam')
    const old = await oldPlan(page)
    expect(old.length).toBeGreaterThan(0)
    const oldMinutes = await page.getByText(/of 60 minutes/).first().textContent()

    await switchExam(browser, true)
    await page.goto('/en/exam')
    await expect(page.locator('.ds-root').first()).toBeVisible()
    await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible()
    expect(await newPlan(page)).toEqual(old)
    await expect(page.getByText('10', { exact: true }).filter({ visible: true }).first()).toBeVisible()
    expect(oldMinutes).toContain('60')
    await expect(page.getByRole('progressbar', { name: '0 of 60 minutes today' }).first()).toBeAttached()

    // A tick by hand is kept: it moves the entry under "Done today".
    const first = page.locator('.ed-plan-row').first()
    const name = (await first.locator('a').textContent())!.replace(/\d+ cards?.*$/, '').trim()
    await first.getByRole('checkbox').check()
    await expect(page.getByRole('list', { name: 'Done today' }).getByRole('link', { name: new RegExp(name.slice(0, 12)) })).toBeVisible()

    for (const [path, heading] of [['/en/exam/practise', 'Practise'], ['/en/exam/results', 'Progress']] as const) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
    }
  })

  test('the settings sheet keeps the exam date and the minutes, and the look', async ({ browser, page }) => {
    test.slow()
    await switchExam(browser, true)
    await signIn(page, await account(browser))
    await page.goto('/en/exam')
    await page.getByRole('button', { name: 'Settings' }).click()
    const sheet = page.getByRole('dialog', { name: 'Settings' })
    await sheet.getByLabel('Exam date').fill(dayFromNow(20))
    await sheet.getByRole('button', { name: 'More minutes' }).click()
    await sheet.getByRole('button', { name: 'Save' }).click()
    await expect(sheet.getByText('Saved.')).toBeVisible()
    await sheet.getByRole('radio', { name: /Native/ }).check()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'native')
    await sheet.getByRole('button', { name: /^(Close settings|Done)$/ }).click()
    await page.reload()
    await expect(page.getByText('20', { exact: true }).filter({ visible: true }).first()).toBeVisible()
    await expect(page.getByRole('progressbar', { name: '0 of 125 minutes today' }).first()).toBeAttached()
  })

  test('no axe violations in four themes, light and dark, at 440, 1536 and 2048 px; the sheet too', async ({ browser, page }) => {
    test.setTimeout(600_000)
    await switchExam(browser, false)
    const id = await signIn(page, await account(browser))
    await setExamProfile(page)
    await switchExam(browser, true)
    for (const theme of themes) {
      for (const mode of modes) {
        const stored = await page.request.patch(`/api/users/${id}`, { data: { colorMode: mode, textSize: 'normal', theme } })
        expect(stored.ok()).toBe(true)
        for (const width of widths) {
          await page.setViewportSize({ height: width === 440 ? 956 : 864, width })
          for (const path of pages) {
            await page.goto(path)
            await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
            // Not the loading state, which streams first.
            await expect(page.locator('.ds-root h1')).toBeVisible()
            await page.evaluate(() => document.fonts.ready)
            const { violations } = await new AxeBuilder({ page }).analyze()
            expect(violations.map(({ id: rule, nodes }) => `${theme}/${mode}/${width}${path}: ${rule} ${nodes[0]?.target}`)).toEqual([])
          }
        }
        await page.setViewportSize({ height: 956, width: 440 })
        await page.goto('/en/exam')
        await page.getByRole('button', { name: 'Settings' }).click()
        await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible()
        const { violations } = await new AxeBuilder({ page }).analyze()
        expect(violations.map(({ id: rule }) => `${theme}/${mode} sheet: ${rule}`)).toEqual([])
      }
    }
  })

  test('layout shift under 0.05, nothing sticks out at 360 px (also in Bangla), a picture per theme', async ({ browser, page }) => {
    test.setTimeout(300_000)
    await switchExam(browser, false)
    const id = await signIn(page, await account(browser))
    await setExamProfile(page)
    await switchExam(browser, true)
    await page.setViewportSize({ height: 740, width: 360 })
    for (const path of [...pages, '/bn/exam', '/bn/exam/practise', '/bn/exam/results']) {
      await page.goto(path)
      await page.waitForLoadState('networkidle')
      await expect(page.locator('.ds-root h1')).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBe(0)
    }
    // Once: every script added runs on every load after it, and each would count the shifts again.
    await page.addInitScript(() => {
      ;(window as unknown as { shift: number }).shift = 0
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as unknown as { hadRecentInput: boolean; value: number }[]) if (!entry.hadRecentInput) (window as unknown as { shift: number }).shift += entry.value
      }).observe({ buffered: true, type: 'layout-shift' })
    })
    for (const path of pages) {
      await page.goto(path)
      await page.waitForLoadState('networkidle')
      await expect(page.locator('.ds-root h1')).toBeVisible()
      expect(await page.evaluate(() => (window as unknown as { shift: number }).shift), path).toBeLessThan(0.05)
    }
    await page.setViewportSize({ height: 956, width: 440 })
    for (const theme of themes) {
      expect((await page.request.patch(`/api/users/${id}`, { data: { colorMode: 'light', textSize: 'normal', theme } })).ok()).toBe(true)
      await page.goto('/en/exam')
      // Not the loading state, which streams first.
      await expect(page.locator('.ds-root h1')).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      // A readiness meter takes its row, also in the themes that have no area tile beside it.
      const meter = await page.locator('.ed-ready-row:visible .ed-ready-top').first().boundingBox()
      expect(meter!.width, theme).toBeGreaterThan(300)
      await expect(page).toHaveScreenshot(`today-${theme}.png`, {
        mask: [page.locator('.ds-t-numeral'), page.locator('.ed-plan-row'), page.locator('.ed-week'), page.locator('.ds-t-meta')],
        maxDiffPixelRatio: 0.03,
      })
    }
  })
})
