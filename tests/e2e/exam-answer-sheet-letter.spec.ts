import path from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'

import { hasBuild, startApp } from './support/app-server'
import { grants } from './support/grants'

/**
 * Schreiben and the exam clock on the answer sheet (#260) on a narrow phone, with a stand-in for the AI's provider and
 * shortened clocks. Everything typed here is invented.
 */
const password = 'a-long-enough-password'
const phone = { height: 740, width: 360 }
/** Lesen then has 13.5 seconds, Schreiben 9. */
const factor = '0.005'
const written = 'Sehr geehrte Frau Lorenz,\n\nleider ich kann nächste Woche nicht kommen, weil ich bin krank. Ich fehle eine Woche. Was kann ich zu Hause üben? Welches Material brauche ich?\n\nMit freundlichen Grüßen\nAda'
const tasks = [
  { points: ['Warum Sie schreiben', 'Seit wann es kalt ist', 'Was Sie vorschlagen', 'Wann Sie Zeit haben'], situation: 'Die Heizung in Ihrer Probewohnung ist kaputt.' },
  { points: ['Ihre Bitte', 'Der Grund', 'Wie lange', 'Ihr Dank'], situation: 'Sie können nicht zum Probekurs kommen.' },
]

test.use({ serviceWorkers: 'block', viewport: phone })
test.skip(!hasBuild, 'needs the production build')

let app: Awaited<ReturnType<typeof startApp>>
let baseURL: string

test.beforeAll(async () => {
  app = await startApp({ AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'not-a-key', MOCK_CLOCK_FACTOR: factor, NODE_OPTIONS: `--import=${path.resolve('tests/e2e/support/anthropic-stand-in.mjs')}` })
  baseURL = `http://localhost:${app.port}`
})
test.afterAll(() => app?.stop())

async function asAdmin<T>(browser: Browser, work: (request: APIRequestContext) => Promise<T>): Promise<T> {
  const context = await browser.newContext({ baseURL })
  try {
    const signedIn = await context.request.post('/api/users/login', { data: { email: 'admin@vashabid.local', password: 'change-me-in-development' } })
    expect(signedIn.ok()).toBe(true)
    return await work(context.request)
  } finally {
    await context.close()
  }
}

async function account(browser: Browser, features: string[]): Promise<string> {
  const email = `sheet-letter-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  await asAdmin(browser, async (request) => {
    const created = await request.post('/api/users', {
      data: { accountStatus: 'active', displayName: 'Sheet writer', email, ...grants(features), password, role: 'learner', supportMode: 'en', uiLocale: 'en' },
    })
    expect(created.status()).toBe(201)
  })
  return email
}

/** A device of this learner. */
async function device(browser: Browser, email: string): Promise<Page> {
  const context = await browser.newContext({ baseURL, hasTouch: true, viewport: phone })
  const page = await context.newPage()
  expect((await page.request.post('/api/users/login', { data: { email, password } })).ok()).toBe(true)
  return page
}

const main = (page: Page) => page.getByRole('main')
const paper = (page: Page) => page.getByRole('region', { name: 'Antwortbogen' })
const letter = (page: Page) => main(page).getByRole('textbox', { name: 'Brief' })
const turnTo = (page: Page, area: '1 Hören' | '2 Lesen' | '3 Schreiben') => main(page).getByRole('button', { exact: true, name: area }).click()
const saved = (page: Page) => expect(main(page).getByText('Saved', { exact: true })).toBeVisible({ timeout: 15_000 })
const said = (page: Page, text: string) => expect(main(page).getByText(text, { exact: true })).toBeVisible({ timeout: 25_000 })
const shot = (page: Page, name: string) => page.screenshot({ fullPage: true, path: `test-results/sheet-letter-${name}.png` })

async function looksRight(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  // The sheet is drawn where there is one: neither axe nor the width says anything of an empty one.
  for (const body of await page.locator('.as-body').all()) await expect(body).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations).toEqual([])
}

async function newSheet(page: Page) {
  await page.goto('/en/exams/dtz-b1/practise/sheets')
  await main(page).getByLabel('Link or name of the book').fill('Musterbuch')
  await main(page).getByLabel('Name of the test').fill(`Schreibtest ${Date.now()}`)
}

async function pasteTask(page: Page, name: 'A' | 'B', task: (typeof tasks)[number]) {
  await main(page).getByLabel(`Situation, task ${name}`).fill(task.situation)
  for (const [index, point] of task.points.entries()) await main(page).getByLabel(`Point ${index + 1}, task ${name}`).fill(point)
}

async function start(page: Page): Promise<string> {
  await main(page).getByRole('button', { exact: true, name: 'Start' }).click()
  await expect(page).toHaveURL(/\/practise\/sheets\/\d+$/)
  await expect(paper(page)).toBeVisible()
  return page.url()
}

async function enterPersonPoints(page: Page) {
  await main(page).getByText("Enter a person's points", { exact: true }).click()
  for (const [criterion, points] of [['The task', '2'], ['Does it work', '2'], ['Grammar and spelling', '1'], ['Words', '2']]) {
    await main(page).getByRole('combobox', { name: new RegExp(`^Points for ${criterion}`) }).selectOption(points)
  }
  await main(page).getByRole('radio', { name: 'Teacher' }).check()
  await main(page).getByRole('button', { name: 'Save the points' }).click()
}

test('the letter is written on the sheet, graded by AI after consent, and a person’s points stand before that', async ({ browser }) => {
  test.setTimeout(180_000)
  const email = await account(browser, ['ai', 'dtz-b1'])
  const page = await device(browser, email)
  await newSheet(page)
  await main(page).getByRole('checkbox', { name: 'Write the letter on the sheet' }).check()
  await pasteTask(page, 'A', tasks[0])
  await main(page).getByRole('button', { name: 'Add task B' }).click()
  await pasteTask(page, 'B', tasks[1])
  await main(page).getByRole('group', { name: 'Hören' }).getByRole('checkbox', { name: /^Teil 1/ }).check()
  await looksRight(page)
  await shot(page, 'start')
  const sheet = await start(page)

  await turnTo(page, '3 Schreiben')
  await expect(main(page).getByRole('region', { name: 'Aufgabe A' })).toContainText(tasks[0].situation)
  await letter(page).fill('Sehr geehrte Frau Lorenz,')
  await saved(page)
  await looksRight(page)
  await page.reload()
  await turnTo(page, '3 Schreiben')
  await expect(letter(page)).toHaveValue('Sehr geehrte Frau Lorenz,')

  // A request that fails is sent again until it has worked.
  await page.route('**/letter', (route) => route.abort())
  await letter(page).fill(written)
  await expect(main(page).getByText(/^Your text can't be saved right now/)).toBeVisible({ timeout: 20_000 })
  await page.unroute('**/letter')
  await saved(page)

  // Another device has the same letter.
  const other = await device(browser, email)
  await other.goto(sheet)
  await turnTo(other, '3 Schreiben')
  await expect(letter(other)).toHaveValue(written)
  await other.context().close()

  // With two tasks, the box says which was written.
  await main(page).getByRole('button', { name: 'Hand in and check' }).click()
  await said(page, 'First cross A or B on the Schreiben page: which task did you write?')
  // The page shows the cross at once: the reload waits until the server has it.
  const kept = page.waitForResponse((response) => response.request().method() === 'POST' && 'next-action' in response.request().headers())
  await main(page).getByRole('radio', { name: 'B' }).click()
  await expect(main(page).getByRole('radio', { name: 'B' })).toBeChecked()
  await (await kept).finished()
  await page.reload()
  await turnTo(page, '3 Schreiben')
  await expect(main(page).getByRole('radio', { name: 'B' })).toBeChecked()
  await shot(page, 'writing')
  await main(page).getByRole('button', { name: 'Hand in and check' }).click()
  await main(page).getByRole('button', { name: 'Yes, hand in' }).click()
  await main(page).getByRole('button', { name: 'Show my score' }).click()

  // Nothing went to an AI: the learner has not agreed yet.
  await said(page, 'Schreiben: no grade yet. See under the sheet.')
  await looksRight(page)
  await shot(page, 'consent')
  await main(page).getByRole('button', { name: 'Yes, have it graded by AI' }).click()
  await said(page, 'Schreiben: 8 of 20 points')
  await said(page, 'A practice estimate by an AI.')
  await expect(main(page).getByText('weil ich krank bin', { exact: true })).toBeVisible()
  await looksRight(page)
  await shot(page, 'graded')

  await enterPersonPoints(page)
  await said(page, 'Schreiben: 7 of 20 points')
  await said(page, 'Entered by hand. Rated by: Teacher')
  await said(page, 'The AI’s estimate: 8 of 20 points.')
  await page.reload()
  await said(page, 'Schreiben: 7 of 20 points')
  await looksRight(page)
  await shot(page, 'person-points')

  // The pasted task is in no list, and the sheet's letter is not one of the site's.
  for (const address of ['/en/exams/dtz-b1/practise', '/en/exams/dtz-b1/results']) {
    await page.goto(address)
    await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible()
    await expect(main(page).getByText(tasks[1].situation)).toHaveCount(0)
  }
  await page.context().close()
})

test('without AI the points are a person’s', async ({ browser }) => {
  test.setTimeout(90_000)
  const page = await device(browser, await account(browser, ['dtz-b1']))
  await newSheet(page)
  await main(page).getByRole('checkbox', { name: 'Write the letter on the sheet' }).check()
  await pasteTask(page, 'A', tasks[0])
  await start(page)
  await expect(paper(page).getByRole('button', { name: 'Unterschreiben' })).toBeVisible()
  await letter(page).fill(written)
  await saved(page)
  await shot(page, 'schreiben-only')
  await main(page).getByRole('button', { exact: true, name: 'Hand in' }).click()
  await main(page).getByRole('button', { name: 'Yes, hand in' }).click()
  await said(page, 'Schreiben: no grade yet. See under the sheet.')
  await expect(main(page).getByRole('button', { name: 'Yes, have it graded by AI' })).toHaveCount(0)
  await enterPersonPoints(page)
  await said(page, 'Schreiben: 7 of 20 points')
  await looksRight(page)
  await shot(page, 'without-ai')
  await page.context().close()
})

test('the exam clock goes on through a reload and on another device, and locks its part alone', async ({ browser }) => {
  test.setTimeout(120_000)
  const email = await account(browser, ['dtz-b1'])
  const page = await device(browser, email)
  await newSheet(page)
  await main(page).getByRole('checkbox', { name: 'Write the letter on the sheet' }).check()
  await pasteTask(page, 'A', tasks[0])
  await main(page).getByRole('group', { name: 'Lesen' }).getByRole('checkbox', { name: /^Teil 4/ }).check()
  await main(page).getByRole('checkbox', { name: 'Exam clock' }).check()
  const sheet = await start(page)
  await expect(main(page).getByRole('timer')).toHaveCount(0)
  await expect(main(page).getByRole('button', { name: /^Start the clock: Schreiben/ })).toHaveCount(0)
  await looksRight(page)

  await main(page).getByRole('button', { name: /^Start the clock: Lesen/ }).click()
  await expect(main(page).getByRole('timer', { name: 'Lesen: time left' })).toBeVisible()
  await paper(page).locator('[data-box="37-richtig"]').click()
  await saved(page)
  await shot(page, 'clock')
  await page.reload()
  await expect(main(page).getByRole('timer', { name: 'Lesen: time left' })).toBeVisible()
  const other = await device(browser, email)
  await other.goto(sheet)
  await expect(main(other).getByRole('timer', { name: 'Lesen: time left' })).toBeVisible()
  await other.context().close()

  await said(page, 'Lesen: the time is up. Its boxes are locked.')
  await expect(paper(page).locator('[data-box="38-falsch"]')).toHaveAttribute('aria-disabled', 'true')
  await shot(page, 'lesen-over')

  // Each clock is started on its own page.
  await turnTo(page, '3 Schreiben')
  await main(page).getByRole('button', { name: /^Start the clock: Schreiben/ }).click()
  await letter(page).fill(written)
  await said(page, 'Schreiben: the time is up. Your letter stays as it is.')
  await expect(letter(page)).not.toBeEditable()
  await page.reload()
  await turnTo(page, '3 Schreiben')
  await expect(letter(page)).toHaveValue(written)
  await expect(letter(page)).not.toBeEditable()
  await looksRight(page)
  await shot(page, 'both-over')

  // Locked parts are still handed in, checked and scored.
  await main(page).getByRole('button', { name: 'Hand in and check' }).click()
  await main(page).getByRole('button', { name: 'Yes, hand in' }).click()
  await main(page).getByRole('button', { name: 'Show my score' }).click()
  await said(page, 'Schreiben: no grade yet. See under the sheet.')
  await looksRight(page)
  await page.context().close()
})

test('words that did not reach the sheet before the clock ran out are still there to copy, also after a reload', async ({ browser }) => {
  test.setTimeout(120_000)
  const page = await device(browser, await account(browser, ['dtz-b1']))
  await newSheet(page)
  await main(page).getByRole('checkbox', { name: 'Write the letter on the sheet' }).check()
  await pasteTask(page, 'A', tasks[0])
  await main(page).getByRole('checkbox', { name: 'Exam clock' }).check()
  await start(page)
  await letter(page).fill('Sehr geehrte Frau Lorenz,')
  await saved(page)
  await main(page).getByRole('button', { name: /^Start the clock: Schreiben/ }).click()

  await page.route('**/letter', (route) => route.abort())
  await letter(page).fill(written)
  await said(page, 'Schreiben: the time is up. Your letter stays as it is.')
  // The server takes nothing that is more than its few seconds late.
  await page.waitForTimeout(6_000)
  await page.unroute('**/letter')
  const unsent = main(page).getByRole('region', { name: 'A text that was not handed in' })
  await expect(unsent).toContainText('Mit freundlichen Grüßen', { timeout: 20_000 })
  await expect(letter(page)).toHaveValue('Sehr geehrte Frau Lorenz,')
  await looksRight(page)
  await shot(page, 'unsent')
  await page.reload()
  await expect(unsent).toContainText('Mit freundlichen Grüßen')

  await main(page).getByRole('button', { exact: true, name: 'Hand in' }).click()
  await main(page).getByRole('button', { name: 'Yes, hand in' }).click()
  await said(page, 'Not everything you typed reached the sheet. Copy it from above, then hand in again.')
  await main(page).getByRole('button', { name: 'Yes, hand in' }).click()
  // What reached the sheet was the first line alone: too short to be worth a point.
  await said(page, 'Schreiben: 0 of 20 points')
  await expect(unsent).toContainText('Mit freundlichen Grüßen')
  await looksRight(page)
  await page.context().close()
})

test('words that did not reach the sheet before another device handed it in are there to copy, beside the sheet as it stands', async ({ browser }) => {
  test.setTimeout(120_000)
  const email = await account(browser, ['dtz-b1'])
  const page = await device(browser, email)
  await newSheet(page)
  await main(page).getByRole('checkbox', { name: 'Write the letter on the sheet' }).check()
  await pasteTask(page, 'A', tasks[0])
  await main(page).getByRole('group', { name: 'Hören' }).getByRole('checkbox', { name: /^Teil 1/ }).check()
  const sheet = await start(page)
  await turnTo(page, '3 Schreiben')
  await letter(page).fill('Sehr geehrte Frau Lorenz,')
  await saved(page)

  await page.route('**/letter', (route) => route.abort())
  await letter(page).fill(written)
  const other = await device(browser, email)
  await other.goto(sheet)
  await main(other).getByRole('button', { name: 'Hand in and check' }).click()
  await main(other).getByRole('button', { name: 'Yes, hand in' }).click()
  await expect(main(other).getByRole('button', { name: 'Show my score' })).toBeVisible()
  await page.unroute('**/letter')

  await expect(main(page).getByRole('region', { name: 'A text that was not handed in' })).toContainText('Mit freundlichen Grüßen', { timeout: 40_000 })
  await said(page, 'This letter can\'t be changed any more. Copy what you want to keep.')
  await expect(letter(page)).toBeVisible()
  await looksRight(page)
  await other.context().close()
  await page.context().close()
})

const switchNewDesign = (browser: Browser, on: boolean) =>
  asAdmin(browser, async (request) => expect((await request.post('/api/globals/design-preview', { data: { exam: on, frame: on, players: on } })).ok()).toBe(true))

test.describe('in the new design', () => {
  test.beforeAll(({ browser }) => switchNewDesign(browser, true))
  test.afterAll(({ browser }) => switchNewDesign(browser, false))

  test('the letter, the clocks and the grade in four themes, light and dark: no axe violation, nothing sticks out', async ({ browser }) => {
    test.setTimeout(600_000)
    const page = await device(browser, await account(browser, ['ai', 'dtz-b1']))
    const { user } = (await (await page.request.get('/api/users/me')).json()) as { user: { id: number } }

    /** Looks at the state that `open` brings up, on a small phone and a computer. */
    async function everywhere(open: () => Promise<unknown>) {
      for (const theme of ['coded', 'quiet', 'quiet-blue', 'native']) {
        for (const colorMode of ['light', 'dark']) {
          expect((await page.request.patch(`/api/users/${user.id}`, { data: { colorMode, theme } })).ok()).toBe(true)
          for (const viewport of [phone, { height: 1080, width: 1920 }]) {
            await page.setViewportSize(viewport)
            await open()
            await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
            await looksRight(page)
          }
        }
      }
    }

    await everywhere(async () => {
      await newSheet(page)
      await main(page).getByRole('checkbox', { name: 'Write the letter on the sheet' }).check()
      await main(page).getByRole('button', { name: 'Add task B' }).click()
    })

    await newSheet(page)
    await main(page).getByRole('checkbox', { name: 'Write the letter on the sheet' }).check()
    await pasteTask(page, 'A', tasks[0])
    await main(page).getByRole('button', { name: 'Add task B' }).click()
    await pasteTask(page, 'B', tasks[1])
    await main(page).getByRole('group', { name: 'Lesen' }).getByRole('checkbox', { name: /^Teil 4/ }).check()
    await main(page).getByRole('checkbox', { name: 'Exam clock' }).check()
    const sheet = await start(page)
    const open = async () => {
      await page.goto(sheet)
      await turnTo(page, '3 Schreiben')
    }
    await turnTo(page, '3 Schreiben')
    await letter(page).fill(written)
    await saved(page)

    // The clocks still to start, and what is said where the box is missing.
    await everywhere(async () => {
      await open()
      await main(page).getByRole('button', { name: 'Hand in and check' }).click()
      await said(page, 'First cross A or B on the Schreiben page: which task did you write?')
    })

    await open()
    await main(page).getByRole('radio', { name: 'A' }).click()
    await main(page).getByRole('button', { name: /^Start the clock: Schreiben/ }).click()
    await turnTo(page, '2 Lesen')
    await main(page).getByRole('button', { name: /^Start the clock: Lesen/ }).click()
    await turnTo(page, '3 Schreiben')
    await said(page, 'Schreiben: the time is up. Your letter stays as it is.')
    await said(page, 'Lesen: the time is up. Its boxes are locked.')
    await everywhere(open)

    await open()
    await main(page).getByRole('button', { name: 'Hand in and check' }).click()
    await main(page).getByRole('button', { name: 'Yes, hand in' }).click()
    await main(page).getByRole('button', { name: 'Show my score' }).click()
    await main(page).getByRole('button', { name: 'Yes, have it graded by AI' }).click()
    await said(page, 'Schreiben: 8 of 20 points')
    await everywhere(open)
    await page.context().close()
  })
})
