import AxeBuilder from '@axe-core/playwright'
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'

import { grants } from './support/grants'

/** Access per exam and the start page (#213), in the browser. */
const password = 'a-long-enough-password'
const themes = ['coded', 'quiet', 'quiet-blue', 'native'] as const
const modes = ['light', 'dark'] as const

const DTZ_PAGES = ['/exams/dtz-b1', '/exams/dtz-b1/day', '/exams/dtz-b1/practise', '/exams/dtz-b1/words', '/exams/dtz-b1/results', '/exams/dtz-b1/mock'] as const
const LID_PAGES = ['/exams/lid', '/exams/lid/cards'] as const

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

async function account(browser: Browser, name: string, access: string[], startPage = 'home') {
  const email = `access-${name}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  const id = await asAdmin(browser, async (request) => {
    const created = await request.post('/api/users', {
      data: { accountStatus: 'active', displayName: 'Access learner', email, ...grants(access), password, role: 'learner', startPage, supportMode: 'en', uiLocale: 'en' },
    })
    expect(created.status()).toBe(201)
    return (await created.json()).doc.id as number
  })
  return { email, id }
}

async function signIn(page: Page, email: string) {
  await page.goto('/en/login')
  await page.locator('input[name=email]').fill(email)
  await page.locator('input[name=password]').fill(password)
  await page.getByTestId('login-submit').click()
  await expect(page).not.toHaveURL(/\/login/)
}

/** Where the installed app's start leads this browser. */
const startOfApp = async (page: Page) => (await page.request.get('/start', { maxRedirects: 0 })).headers().location

const examLinks = (page: Page) => page.locator('a[href^="/en/exams"]').evaluateAll((links) => [...new Set(links.map((link) => link.getAttribute('href')!))])

for (const [only, its, others] of [
  ['dtz-b1', DTZ_PAGES, LID_PAGES],
  ['lid', LID_PAGES, DTZ_PAGES],
] as const) {
  test(`an account with only ${only} has its pages and nothing of the other exam`, async ({ browser, page }) => {
    await signIn(page, (await account(browser, only, [only])).email)

    for (const path of its) expect((await page.goto(`/en${path}`))?.status(), path).toBe(200)
    for (const path of others) {
      expect((await page.goto(`/en${path}`))?.status(), path).toBe(404)
      await expect(page.getByRole('heading', { name: 'Page not found' }), path).toBeVisible()
      // The way back is to the exam they have.
      await expect(page.getByRole('main').getByRole('link', { name: 'Back to exam practice' }), path).toHaveAttribute('href', `/en${its[0]}`)
    }
    for (const at of [`/en${its[0]}`, '/en', '/en/words']) {
      await page.goto(at)
      for (const href of await examLinks(page)) expect(href.startsWith('/en/exams/lid'), `${at}: ${href}`).toBe(only === 'lid')
    }
  })
}

test('an account with both exams has both, and one without any has neither', async ({ browser, page }) => {
  await signIn(page, (await account(browser, 'both', ['dtz-b1', 'lid'])).email)
  for (const path of [...DTZ_PAGES, ...LID_PAGES]) expect((await page.goto(`/en${path}`))?.status(), path).toBe(200)

  const none = await browser.newPage()
  await signIn(none, (await account(browser, 'none', [])).email)
  for (const path of [...DTZ_PAGES, ...LID_PAGES]) expect((await none.goto(`/en${path}`))?.status(), path).toBe(404)
  await none.goto('/en/settings')
  await expect(none.getByRole('group', { name: 'Start page' })).toHaveCount(0)
  await none.close()
})

test('the start page: the home by default, then the one chosen in the settings, and the home again once the exam is taken away', async ({ browser, page }) => {
  const { email, id } = await account(browser, 'start', ['dtz-b1', 'lid'])
  await signIn(page, email)
  await expect(page).toHaveURL(/\/en$/)
  expect(await startOfApp(page)).toBe('/en')

  await page.goto('/en/settings')
  const choice = page.getByRole('group', { name: 'Start page' })
  await expect(choice.getByRole('radio')).toHaveCount(3)
  await choice.getByRole('radio', { name: 'Leben in Deutschland' }).check()
  await expect(choice.getByRole('status')).toHaveText('Your start page is saved.')

  expect(await startOfApp(page)).toBe('/en/exams/lid')
  await page.goto('/en/login')
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1\/lid$/)
  await page.goto('/en/words')
  await expect(page.getByRole('link', { name: 'Vashabid. Exam overview' }).first()).toHaveAttribute('href', '/en/exams/lid')
  await page.context().clearCookies()
  await signIn(page, email)
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1\/lid$/)

  await asAdmin(browser, async (request) => expect((await request.patch(`/api/users/${id}`, { data: { exams: ['dtz-b1'] } })).ok()).toBe(true))
  expect(await startOfApp(page)).toBe('/en')
  await page.goto('/en/login')
  await expect(page).toHaveURL(/\/en$/)
})

test('the start page is chosen in the settings of the exam too', async ({ browser, page }) => {
  await signIn(page, (await account(browser, 'exam-settings', ['dtz-b1'], 'dtz-b1')).email)
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1$/)
  // The settings of today's page are open while there is no date.
  const choice = page.getByRole('group', { name: 'Start page' })
  await choice.getByRole('radio', { name: 'Home' }).check()
  await expect(choice.getByRole('status')).toHaveText('Your start page is saved.')

  expect(await startOfApp(page)).toBe('/en')
})

test('the start page is chosen with the keyboard, which keeps its place while each choice is saved', async ({ browser, page }) => {
  await signIn(page, (await account(browser, 'keyboard', ['dtz-b1', 'lid'])).email)
  await page.goto('/en/settings')
  const choice = page.getByRole('group', { name: 'Start page' })

  await choice.getByRole('radio', { name: 'Home' }).focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')

  await expect(choice.getByRole('radio', { name: 'Leben in Deutschland' })).toBeFocused()
  await expect(choice.getByRole('status')).toHaveText('Your start page is saved.')
  await expect.poll(() => startOfApp(page)).toBe('/en/exams/lid')
})

test('the settings with the start page: no axe violation in four themes, light and dark, at 360 px', async ({ browser, page }) => {
  test.setTimeout(120_000)
  const { email, id } = await account(browser, 'axe', ['dtz-b1', 'lid'])
  await page.setViewportSize({ height: 780, width: 360 })
  await signIn(page, email)

  for (const theme of themes) {
    for (const mode of modes) {
      expect((await page.request.patch(`/api/users/${id}`, { data: { colorMode: mode, textSize: 'normal', theme } })).ok()).toBe(true)
      await page.goto('/en/settings')
      await expect(page.getByRole('group', { name: 'Start page' })).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${theme}/${mode}`).toBe(0)
      const { violations } = await new AxeBuilder({ page }).analyze()
      expect(violations.map(({ id: rule, nodes }) => `${theme}/${mode}: ${rule} ${nodes[0]?.target} ${nodes[0]?.any[0]?.message}`)).toEqual([])
      for (const radio of await page.getByRole('group', { name: 'Start page' }).locator('label').all()) expect((await radio.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    }
  }
})
