import { readFileSync } from 'node:fs'

import AxeBuilder from '@axe-core/playwright'
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'

import { hasBuild, startApp } from './support/app-server'
import { removeExamTask } from './support/exam-data'

/**
 * A mock exam on the answer sheet (#261), of the short invented form of `exam-mock.spec.ts`: its marks typed in from
 * paper, and a mock on the screen answered on the sheet beside the tasks. Both score as the present ways do.
 */
// Without a tap on the page itself, a browser may refuse to play by itself: this one is told it may (#170).
test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] }, viewport: { height: 740, width: 360 } })
test.skip(!hasBuild && !process.env.CI, 'needs the production build: run `pnpm build` first')

const password = 'a-long-enough-password'
const exampleTask = (key: string) => JSON.parse(readFileSync(`src/lib/exam-import/example/tasks/${key}.json`, 'utf8')) as {
  items: { answer: string; explanation: { english: string; german: string }; prompt?: string }[]
  title: string
}

let app: Awaited<ReturnType<typeof startApp>>
const created: { forms: number[]; tasks: number[] } = { forms: [], tasks: [] }
const formNumber = 700 + Math.floor(Math.random() * 90)

async function asAdmin<T>(browser: Browser, work: (request: APIRequestContext) => Promise<T>): Promise<T> {
  const context = await browser.newContext({ baseURL: `http://localhost:${app.port}` })
  try {
    const signedIn = await context.request.post('/api/users/login', { data: { email: 'admin@vashabid.local', password: 'change-me-in-development' } })
    expect(signedIn.ok()).toBe(true)
    return await work(context.request)
  } finally {
    await context.close()
  }
}

/** A copy of an example task for the form: a copy of Hören keeps its recording, which belongs to its transcript. */
async function copyOf(request: APIRequestContext, key: string): Promise<number> {
  const found = await request.get(`/api/exam-tasks?depth=0&where[importKey][equals]=${key}`)
  const [doc] = (await found.json()).docs
  expect(doc, `${key} is seeded`).toBeTruthy()
  const task = JSON.parse(JSON.stringify(doc), (name, value) => (['createdAt', 'id', 'importKey', 'updatedAt'].includes(name) ? undefined : value))
  const copy = await request.post('/api/exam-tasks', { data: { ...task, _status: 'published', pool: `form-${formNumber}` } })
  expect(copy.status(), await copy.text()).toBe(201)
  const id = (await copy.json()).doc.id as number
  created.tasks.push(id)
  return id
}

test.beforeAll(async ({ browser }) => {
  // The clocks as they are: no section may end by itself while its sheet is looked at.
  app = await startApp({ MOCK_SHORT_FORMS: 'true' })
  await asAdmin(browser, async (request) => {
    const tasks = [await copyOf(request, 'beispiel-hoeren-1'), await copyOf(request, 'beispiel-lesen-3'), await copyOf(request, 'beispiel-schreiben'), await copyOf(request, 'beispiel-schreiben')]
    const form = await request.post('/api/exam-forms', { data: { _status: 'published', number: formNumber, tasks, title: `Kurzer Probesatz ${formNumber}` } })
    expect(form.status(), await form.text()).toBe(201)
    created.forms.push((await form.json()).doc.id)
  })
})

test.afterAll(async ({ browser }) => {
  if (app) {
    await asAdmin(browser, async (request) => {
      for (const id of created.forms) await request.delete(`/api/exam-forms/${id}`)
      for (const id of created.tasks) await removeExamTask(request, id)
    })
  }
  await app?.stop()
})

async function signIn(browser: Browser, role: 'admin' | 'learner' = 'learner'): Promise<Page> {
  const email = `mock-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  await asAdmin(browser, async (request) => {
    const user = await request.post('/api/users', {
      data: { accountStatus: 'active', displayName: 'Mock learner', email, exams: ['dtz-b1', 'lid'], features: [], startPage: 'dtz-b1', password, role, supportMode: 'en', uiLocale: 'en' },
    })
    expect(user.status()).toBe(201)
  })
  const context = await browser.newContext({ baseURL: `http://localhost:${app.port}`, viewport: { height: 740, width: 360 } })
  const page = await context.newPage()
  await page.goto('/en/login')
  await page.locator('input[name=email]').fill(email)
  await page.locator('input[name=password]').fill(password)
  await page.getByTestId('login-submit').click()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1$/)
  return page
}

async function fitsTheScreen(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
}

const main = (page: Page) => page.getByRole('main')
const paper = (page: Page) => page.getByRole('region', { name: 'Antwortbogen' })
const box = (page: Page, number: number, letter: string) => paper(page).locator(`[data-box="${number}-${letter}"]`)

/** With every item answered a section ends at the tap; else it asks first. */
async function handIn(page: Page) {
  await page.getByRole('button', { name: 'Hand in' }).click()
  const yes = page.getByRole('button', { name: /^Yes, hand in/ })
  if (await yes.count()) await yes.click()
}

async function hasNoAxeViolations(page: Page) {
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
}

test('a paper mock typed on the sheet scores as one typed in the form', async ({ browser }) => {
  test.slow()
  const page = await signIn(browser)
  const answers = [...exampleTask('beispiel-hoeren-1').items, ...exampleTask('beispiel-lesen-3').items].map(({ answer }) => answer)
  const marks = `/en/exams/dtz-b1/mock/forms/${formNumber}/marks`

  await page.goto(marks)
  for (const [at, answer] of answers.entries()) await main(page).getByRole('combobox', { name: String(at + 1), exact: true }).selectOption(answer)
  await main(page).getByRole('button', { name: 'Score the answer sheet' }).click()
  const points = new RegExp(`^Hören and Lesen: ${answers.length} of ${answers.length} points$`)
  await expect(main(page).getByText(points)).toBeVisible()

  await page.goto(marks)
  await main(page).getByRole('switch', { name: 'On the answer sheet' }).click()
  for (const [at, answer] of answers.entries()) {
    // One area of the sheet is shown at a time: the first question is Hören's, the rest are Lesen's.
    if (at === 1) await paper(page).locator('xpath=..').getByRole('button', { name: '2 Lesen' }).click()
    await box(page, at + 1, answer).click()
    await expect(box(page, at + 1, answer)).toHaveAttribute('aria-checked', 'true')
  }
  await fitsTheScreen(page)
  await hasNoAxeViolations(page)
  await page.screenshot({ fullPage: true, path: 'test-results/mock-marks-on-sheet.png' })
  await main(page).getByRole('button', { name: 'Score the answer sheet' }).click()
  await expect(page).toHaveURL(/\/mock\/\d+$/)
  await expect(main(page).getByText(points)).toBeVisible()
  await page.context().close()
})

test('a mock on the screen is answered on the sheet, on a phone and beside the tasks on a computer', async ({ browser }) => {
  test.slow()
  const page = await signIn(browser)
  const hoeren = exampleTask('beispiel-hoeren-1')
  const lesen = exampleTask('beispiel-lesen-3')
  const onSheet = () => page.getByRole('switch', { name: 'Answer sheet' })
  const views = () => page.getByRole('group', { name: 'View' })
  const saved = () => page.waitForResponse((response) => response.url().endsWith('/answers') && Object.keys(response.request().postDataJSON()?.answers ?? {}).length > 0)

  await page.goto('/en/exams/dtz-b1/mock')
  const card = page.getByRole('region', { name: `Kurzer Probesatz ${formNumber}` })
  await card.getByRole('button', { name: `Begin practice exam ${formNumber}` }).click()
  await card.getByRole('button', { name: 'Yes, begin' }).click()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1\/mock\/\d+$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Hören' })).toBeVisible()
  await expect(paper(page)).toHaveCount(0)
  await onSheet().click()
  // Only the open section's items, with the recording still there to hear.
  await expect(paper(page).getByRole('radiogroup')).toHaveCount(hoeren.items.length)
  await expect(page.getByRole('region', { name: 'Recordings' })).toBeVisible()
  // As the page's data has it, with its quotes escaped or not.
  const html = (await (await page.request.get(page.url())).text()).replaceAll('\\"', '"')
  for (const { answer, explanation } of [...hoeren.items, ...lesen.items]) {
    expect(html).not.toContain(explanation.german.slice(0, 40))
    expect(html).not.toMatch(new RegExp(`"(?:answer|right|rightAnswer|correct)":"${answer}"`))
  }
  const sent = saved()
  await box(page, 1, hoeren.items[0].answer).click()
  await sent
  await fitsTheScreen(page)
  await hasNoAxeViolations(page)
  await page.screenshot({ path: 'test-results/mock-sheet-phone.png' })
  await views().getByRole('button', { name: 'Tasks' }).click()
  await expect(paper(page)).toBeHidden()
  await expect(page.getByRole('group', { name: hoeren.items[0].prompt }).getByRole('radio', { name: new RegExp(`^${hoeren.items[0].answer} `) })).toBeChecked()
  await handIn(page)

  await expect(page.getByRole('heading', { level: 1, name: 'Lesen' })).toBeVisible()
  // As before until it is asked for again.
  await expect(paper(page)).toHaveCount(0)
  await page.setViewportSize({ height: 1080, width: 1920 })
  await onSheet().click()
  await expect(paper(page)).toBeVisible()
  await expect(views()).toBeHidden()
  const prompt = page.getByRole('group', { name: lesen.items[0].prompt })
  await expect(prompt).toBeVisible()
  const [tasks, sheet] = [await prompt.boundingBox(), await paper(page).boundingBox()]
  expect(sheet!.x).toBeGreaterThan(tasks!.x + tasks!.width)
  for (const [at, { answer }] of lesen.items.entries()) {
    const kept = saved()
    await box(page, hoeren.items.length + at + 1, answer).click()
    await kept
  }
  await expect(prompt.getByRole('radio', { name: lesen.items[0].answer })).toBeChecked()
  await fitsTheScreen(page)
  await hasNoAxeViolations(page)
  await page.screenshot({ path: 'test-results/mock-sheet-computer.png' })
  await handIn(page)

  await expect(page.getByRole('heading', { level: 1, name: 'Schreiben' })).toBeVisible()
  await expect(onSheet()).toHaveCount(0)
  await page.getByRole('button', { name: 'Write task A' }).click()
  await page.getByRole('textbox', { name: /letter/i }).fill('Sehr geehrte Damen und Herren,')
  await handIn(page)
  const all = hoeren.items.length + lesen.items.length
  await expect(page.getByText(new RegExp(`^Hören and Lesen: ${all} of ${all} points$`))).toBeVisible({ timeout: 30_000 })
  await page.context().close()
})

test('in the player of the new design, a text and its questions stand under each other while the sheet is beside them', async ({ browser }) => {
  test.slow()
  // Admins see the new design.
  const page = await signIn(browser, 'admin')
  await page.setViewportSize({ height: 900, width: 1280 })
  await page.goto('/en/exams/dtz-b1/mock')
  const card = page.getByRole('region', { name: `Kurzer Probesatz ${formNumber}` })
  await card.getByRole('button', { name: `Begin practice exam ${formNumber}` }).click()
  await card.getByRole('button', { name: 'Yes, begin' }).click()
  // The new design asks once, with the same word.
  await page.getByRole('button', { name: 'Hand in' }).click()
  await page.getByRole('button', { name: 'Hand in' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Lesen' })).toBeVisible()

  const text = page.getByRole('group', { name: 'Text' })
  // The task's own box comes before the sheet's.
  const question = page.getByRole('radio', { name: 'richtig' }).first()
  const [left, right] = [await text.boundingBox(), await question.boundingBox()]
  expect(right!.x).toBeGreaterThan(left!.x + left!.width)

  await page.getByRole('switch', { name: 'Answer sheet' }).click()
  const [above, below, sheet] = [await text.boundingBox(), await question.boundingBox(), await paper(page).boundingBox()]
  expect(below!.y).toBeGreaterThan(above!.y + above!.height)
  expect(sheet!.x).toBeGreaterThan(above!.x + above!.width)
  expect(above!.width).toBeGreaterThan(500)
  await fitsTheScreen(page)
  await hasNoAxeViolations(page)
  await page.context().close()
})

for (const [design, role] of [['today’s player', 'learner'], ['the player of the new design', 'admin']] as const) {
  test(`in ${design}, the switch between tasks and sheet stays clear of a phone’s home indicator`, async ({ browser }) => {
    test.slow()
    const page = await signIn(browser, role)
    await page.goto('/en/exams/dtz-b1/mock')
    const card = page.getByRole('region', { name: `Kurzer Probesatz ${formNumber}` })
    await card.getByRole('button', { name: `Begin practice exam ${formNumber}` }).click()
    await card.getByRole('button', { name: 'Yes, begin' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Hören' })).toBeVisible()
    await page.getByRole('switch', { name: 'Answer sheet' }).click()
    // Short, so that the sheet scrolls under the switch.
    await page.setViewportSize({ height: 420, width: 360 })
    // The indicator of a phone, which Chromium has none of: the sites' own name for its height.
    await page.evaluate(() => [document.documentElement, ...document.querySelectorAll<HTMLElement>('.ds-root')].forEach((each) => each.style.setProperty('--safe-bottom', '34px')))
    // The sheet's head near the top, its end far below the foot of the screen.
    await page.getByRole('region', { name: 'Antwortbogen' }).evaluate((sheet) => window.scrollBy(0, sheet.getBoundingClientRect().top - 120))
    const views = page.getByRole('group', { name: 'View' })
    const button = (await views.getByRole('button', { name: 'Tasks' }).boundingBox())!
    const bar = page.locator('.ds-pl-answerbar')
    const floor = role === 'admin' ? (await bar.boundingBox())!.y : 420 - 34
    expect(button.y + button.height).toBeLessThanOrEqual(floor + 0.5)
    // And it is at the foot, not somewhere up the page.
    expect(button.y + button.height).toBeGreaterThan(floor - 24)
    await page.context().close()
  })
}
