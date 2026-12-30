import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'

/** Tests from outside that an admin prepares (#261), on a narrow phone. Everything typed here is invented. */
const password = 'a-long-enough-password'
const phone = { height: 740, width: 360 }

test.use({ hasTouch: true, viewport: phone })

async function account(browser: Browser, role: 'admin' | 'learner'): Promise<string> {
  const email = `prepared-${role}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  const context = await browser.newContext()
  try {
    const signedIn = await context.request.post('/api/users/login', { data: { email: 'admin@vashabid.local', password: 'change-me-in-development' } })
    expect(signedIn.ok()).toBe(true)
    const created = await context.request.post('/api/users', {
      data: { accountStatus: 'active', displayName: `Prepared ${role}`, email, exams: ['dtz-b1'], features: [], startPage: 'dtz-b1', password, role, supportMode: 'en', uiLocale: 'en' },
    })
    expect(created.status()).toBe(201)
  } finally {
    await context.close()
  }
  return email
}

/** A device of this account. */
async function device(browser: Browser, email: string): Promise<Page> {
  const context = await browser.newContext({ hasTouch: true, viewport: phone })
  const page = await context.newPage()
  const response = await page.request.post('/api/users/login', { data: { email, password } })
  expect(response.ok()).toBe(true)
  return page
}

const sheets = '/en/exams/dtz-b1/practise/sheets'
const main = (page: Page) => page.getByRole('main')
const paper = (page: Page) => page.getByRole('region', { name: 'Antwortbogen' })
const box = (page: Page, number: number, letter: string) => paper(page).locator(`[data-box="${number}-${letter}"]`)
const list = (page: Page) => main(page).getByRole('region', { name: 'Prepared tests' })

async function looksRight(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations).toEqual([])
}

async function handInAndCheck(page: Page) {
  await main(page).getByRole('button', { name: 'Hand in and check' }).click()
  await main(page).getByRole('button', { name: 'Yes, hand in' }).click()
  await expect(main(page).getByRole('button', { name: 'Show my score' })).toBeVisible()
  await main(page).getByRole('button', { name: 'Show my score' }).click()
}

test('an admin prepares a test, a learner does it, and a corrected key is noted on the finished sheet', async ({ browser }) => {
  test.setTimeout(180_000)
  const [adminEmail, learnerEmail] = [await account(browser, 'admin'), await account(browser, 'learner')]
  const admin = await device(browser, adminEmail)
  const learner = await device(browser, learnerEmail)
  const stamp = Date.now()
  const name = `Prepared ${stamp}`
  const link = `https://example.com/listening-${stamp}`

  // Only an admin finds the page.
  expect((await learner.goto(`${sheets}/prepare`))!.status()).toBe(404)
  await learner.goto(sheets)
  await expect(main(learner).getByRole('link', { name: 'Prepare tests' })).toHaveCount(0)

  await admin.goto(sheets)
  await main(admin).getByRole('link', { name: 'Prepare tests' }).click()
  await expect(admin).toHaveURL(/\/practise\/sheets\/prepare$/)
  await looksRight(admin)
  // On a wide screen the way back and the heading begin where the form does.
  await admin.setViewportSize({ height: 1080, width: 1920 })
  for (const theme of ['coded', 'quiet', 'quiet-blue', 'native']) {
    await admin.evaluate((chosen) => (document.documentElement.dataset.theme = chosen), theme)
    const left = async (part: Locator) => (await part.boundingBox())!.x
    const form = await left(main(admin).getByRole('region', { name: 'New test' }))
    expect(await left(main(admin).getByRole('heading', { level: 1 })), theme).toBeCloseTo(form, 0)
    expect(await left(main(admin).getByRole('link', { name: 'All sheets' })), theme).toBeCloseTo(form, 0)
  }
  await admin.setViewportSize(phone)
  await main(admin).getByLabel('Link or name of the book').fill(link)
  await main(admin).getByLabel('Name of the test').fill(name)
  await main(admin).getByRole('group', { name: 'Hören' }).getByRole('checkbox', { name: /^Teil 1/ }).check()
  await main(admin).getByRole('button', { name: 'Mark the right answers' }).click()
  await expect(paper(admin)).toBeVisible()
  await box(admin, 1, 'b').tap()
  await box(admin, 2, 'c').tap()
  await expect(main(admin).getByText('2 of 4 marked')).toBeVisible()
  await looksRight(admin)
  await main(admin).getByRole('button', { name: 'Save' }).click()
  await expect(main(admin).getByText(`“${name}” is saved.`)).toBeVisible()

  // The learner finds it, and gets nothing of the key before the hand-in.
  await learner.goto(sheets)
  await expect(list(learner).getByText(name)).toBeVisible()
  await looksRight(learner)
  await list(learner).getByRole('button', { name: `Begin: ${name}` }).click()
  await expect(learner).toHaveURL(/\/practise\/sheets\/\d+$/)
  await expect(paper(learner)).toBeVisible()
  const sheetUrl = learner.url()
  // The page as it is served, with what is handed to its scripts: no letter of the key, and no box marked as right.
  const served = await (await learner.request.get(sheetUrl)).text()
  expect(served).toContain('\\"hasKey\\":true')
  expect(served).not.toMatch(/\\?"right\\?":\\?"(?:[a-hx]|richtig|falsch)\\?"|data-key=|, richtige Antwort/)
  await box(learner, 1, 'a').tap()
  await box(learner, 2, 'c').tap()
  await handInAndCheck(learner)
  await expect(main(learner).getByText('1 / 4', { exact: true })).toBeVisible()
  await expect(main(learner).getByText(/The key was corrected/)).toHaveCount(0)

  // The admin corrects the first answer: the finished sheet is scored again and says so.
  await main(admin).getByRole('button', { name: `Change: ${name}` }).click()
  await main(admin).getByRole('button', { name: 'Mark the right answers' }).click()
  await expect(box(admin, 1, 'b')).toHaveAttribute('aria-checked', 'true')
  await box(admin, 1, 'a').tap()
  await main(admin).getByRole('button', { name: 'Save' }).click()
  await expect(main(admin).getByText(`“${name}” is saved.`)).toBeVisible()
  await learner.reload()
  await expect(main(learner).getByText('2 / 4', { exact: true })).toBeVisible()
  await expect(main(learner).getByText(/The key was corrected on /)).toBeVisible()
  await looksRight(learner)

  // Whoever enters its link is offered the prepared one.
  await learner.goto(sheets)
  await main(learner).getByLabel('Link or name of the book').fill(link)
  await main(learner).getByLabel('Name of the test').fill('my own words')
  await expect(main(learner).getByText(`This test is prepared already: “${name}”.`)).toBeVisible()
  await expect(main(learner).getByRole('button', { name: 'Take the prepared test' })).toBeVisible()
  // Taken from the form, it has the letter and the exam clock that are ticked there.
  await main(learner).getByRole('checkbox', { name: 'Write the letter on the sheet' }).check()
  await main(learner).getByLabel('Situation, task A').fill('Die Heizung in Ihrer Probewohnung ist kaputt.')
  for (const [index, point] of ['Warum Sie schreiben', 'Seit wann es kalt ist', 'Was Sie vorschlagen', 'Wann Sie Zeit haben'].entries()) {
    await main(learner).getByLabel(`Point ${index + 1}, task A`).fill(point)
  }
  await main(learner).getByRole('checkbox', { name: 'Exam clock' }).check()
  await looksRight(learner)
  await main(learner).getByRole('button', { name: 'Take the prepared test' }).click()
  await expect(learner).toHaveURL(/\/practise\/sheets\/\d+$/)
  await main(learner).getByRole('button', { exact: true, name: '3 Schreiben' }).click()
  await expect(main(learner).getByRole('region', { name: 'Aufgabe' })).toContainText('Probewohnung')
  await expect(main(learner).getByRole('textbox', { name: 'Brief' })).toBeVisible()
  await expect(main(learner).getByRole('button', { name: /^Start the clock: Schreiben/ })).toBeVisible()

  // Taken from the list it is gone from the start page, and the finished sheet stays.
  await main(admin).getByRole('button', { name: `Take from the list: ${name}` }).click()
  await expect(main(admin).getByRole('button', { name: `Put back on the list: ${name}` })).toBeVisible()
  await learner.goto(sheets)
  await expect(main(learner).getByRole('heading', { name: 'New sheet' })).toBeVisible()
  await expect(main(learner).getByRole('button', { name: `Begin: ${name}` })).toHaveCount(0)
  await expect(main(learner).getByRole('button', { name: `Do it again: ${name}` })).toHaveCount(0)
  await learner.goto(sheetUrl)
  await expect(main(learner).getByText('2 / 4', { exact: true })).toBeVisible()
  await expect(main(learner).getByRole('link', { name: 'Do it again' })).toHaveCount(0)

  await admin.context().close()
  await learner.context().close()
})
