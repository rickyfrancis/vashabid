import { readFileSync } from 'node:fs'

import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'

import { hasBuild, startApp } from './support/app-server'
import { removeExamTask } from './support/exam-data'

/**
 * A mock exam (#151) on a narrow phone, of a short invented form (the example's Hören 1, Lesen 3 and two letters), with
 * the clock shortened to a fifth: Hören closes by itself, Lesen keeps its answers through a reload, Schreiben is handed
 * in, and only then come the right answers.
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
const formNumber = 900 + Math.floor(Math.random() * 90)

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
  app = await startApp({ MOCK_CLOCK_FACTOR: '0.2', MOCK_SHORT_FORMS: 'true' })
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

async function signIn(browser: Browser): Promise<Page> {
  const email = `mock-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  await asAdmin(browser, async (request) => {
    const user = await request.post('/api/users', {
      data: { accountStatus: 'active', displayName: 'Mock learner', email, exams: ['dtz-b1', 'lid'], features: [], startPage: 'dtz-b1', password, role: 'learner', supportMode: 'en', uiLocale: 'en' },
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

/** Everything the browser receives, but the recording. */
function listen(page: Page) {
  const bodies: Promise<string>[] = []
  page.on('requestfinished', (request) => {
    if (!/\/_next\/static\/|\/recording\/\d+$/.test(request.url())) bodies.push(request.response().then((response) => response?.text() ?? '').catch(() => ''))
  })
  return async () => (await Promise.all(bodies)).join('\n')
}

test('a short mock exam: Hören closes by itself, Lesen keeps its answers, Schreiben is handed in, then the result', async ({ browser }) => {
  test.slow()
  const page = await signIn(browser)
  const received = listen(page)
  const hoeren = exampleTask('beispiel-hoeren-1')
  const lesen = exampleTask('beispiel-lesen-3')

  await page.goto('/en/exams/dtz-b1/mock')
  const card = page.getByRole('region', { name: `Kurzer Probesatz ${formNumber}` })
  await expect(card.getByRole('link', { name: 'Answer key' })).toBeVisible()
  await fitsTheScreen(page)
  await card.getByRole('button', { name: `Begin practice exam ${formNumber}` }).click()
  await card.getByRole('button', { name: 'Yes, begin' }).click()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1\/mock\/\d+$/)
  const mock = page.url().match(/(\d+)$/)![1]

  // Hören: time to read, the recording once, no way to stop it.
  await expect(page.getByRole('heading', { level: 1, name: 'Hören' })).toBeFocused()
  await expect(page.getByRole('timer', { name: 'Time left in Hören' })).toBeVisible()
  // The recording starts by itself when the time to read is over (#170).
  await expect(page.getByText('Listen. The recording plays once.')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('button', { name: 'Play' })).toHaveCount(0)
  for (const name of ['Pause', 'Back 5 seconds', 'From the start']) await expect(page.getByRole('button', { name })).toHaveCount(0)
  await page.getByRole('group', { name: hoeren.items[0].prompt }).getByRole('radio', { name: new RegExp(`^${hoeren.items[0].answer} `) }).check()
  await expect(page.getByText('Your answers are saved.')).toBeVisible()
  await fitsTheScreen(page)
  await page.screenshot({ path: 'test-results/mock-hoeren.png' })
  // No key and not the questions of its form while the mock is open, and no marks typed in: they would show the key.
  expect((await page.request.get(`/en/exams/dtz-b1/mock/forms/${formNumber}/key`)).status()).toBe(404)
  expect((await page.request.get(`/en/exams/dtz-b1/mock/forms/${formNumber}/questions`)).status()).toBe(404)
  expect((await page.request.get(`/en/exams/dtz-b1/mock/forms/${formNumber}/answer-sheet`)).status()).toBe(200)

  // The page is closed until the time of Hören is up: Lesen has begun meanwhile.
  await page.goto('/en/exams/dtz-b1/mock')
  const during = page.getByRole('region', { name: `Kurzer Probesatz ${formNumber}` })
  await expect(page.getByText('While it is open, answer keys, typing in marks and the questions of this practice exam wait until it closes.')).toBeVisible()
  for (const name of ['Answer key', 'Questions to print', 'Enter the marks of a printed answer sheet']) await expect(during.getByRole('link', { name })).toHaveCount(0)
  await page.goto(`/en/exams/dtz-b1/mock/forms/${formNumber}/marks`)
  await expect(page.getByText('Your mock exam is still going on. You can enter the marks of a printed answer sheet once it has closed.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Score the answer sheet' })).toHaveCount(0)
  await page.waitForTimeout(30_000)
  await page.goto(`/en/exams/dtz-b1/mock/${mock}`)
  await expect(page.getByRole('heading', { level: 1, name: 'Lesen' })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Parts of the written exam' }).getByText('Lesen')).toHaveAttribute('aria-current', 'step')

  const first = page.getByRole('group', { name: lesen.items[0].prompt }).getByRole('radio', { name: lesen.items[0].answer })
  // The request that carries the answer: the page says "saved" also while its first request is still on its way.
  const sent = page.waitForResponse((response) => response.url().endsWith('/answers') && Object.keys(response.request().postDataJSON()?.answers ?? {}).length > 0)
  await first.check()
  await sent
  await expect(page.getByText('Your answers are saved.')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('group', { name: lesen.items[0].prompt }).getByRole('radio', { name: lesen.items[0].answer })).toBeChecked()
  await fitsTheScreen(page)
  await page.getByRole('button', { name: 'Hand in' }).click()
  await page.getByRole('button', { name: 'Yes, hand in' }).click()

  // Schreiben: task A or B, then the letter, handed in.
  await expect(page.getByRole('heading', { level: 1, name: 'Schreiben' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Task B' })).toBeVisible()
  await fitsTheScreen(page)
  await page.getByRole('button', { name: 'Write task A' }).click()
  const letter = page.getByRole('textbox', { name: /letter/i })
  // Long enough to be read: without AI it waits for the points a person gives it.
  await letter.fill(
    'Sehr geehrte Damen und Herren,\n\nich kann leider morgen nicht zum Kurs kommen, weil ich krank bin. Ich war heute beim Arzt, und er sagt, ich muss drei Tage zu Hause bleiben. ' +
      'Können Sie mir bitte die Aufgaben schicken? Ich möchte zu Hause lernen. Ich komme am Montag wieder in den Kurs. Vielen Dank für Ihre Hilfe.\n\nMit freundlichen Grüßen',
  )
  await expect(page.getByText(/saved/i).first()).toBeVisible()
  // Nothing of the answers came before the written exam closed.
  // As the page's data has it, with its quotes escaped or not.
  const before = (await received()).replaceAll('\\"', '"')
  for (const { answer, explanation } of [...hoeren.items, ...lesen.items]) {
    expect(before).not.toContain(explanation.german.slice(0, 40))
    expect(before).not.toContain(explanation.english.slice(0, 40))
    // The right answer itself, as anything that says what is right would carry it.
    expect(before).not.toMatch(new RegExp(`"(?:answer|right|rightAnswer|correct)":"${answer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`))
  }
  // Messages have keys named after explanations or proofs; none is named so.
  expect(before).not.toContain('"isRight":')
  await page.getByRole('button', { name: 'Hand in' }).click()
  const yes = page.getByRole('button', { name: /^Yes, hand in/ })
  if (await yes.count()) await yes.click()

  // The result: points without a level for a shortened form, and every item with why.
  await expect(page.getByRole('heading', { level: 1, name: 'Result of the mock exam' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('This practice exam is shorter than the exam, so its points give no level.')).toBeVisible()
  await expect(page.getByText(/^Hören and Lesen: 2 of 3 points$/)).toBeVisible()
  await expect(page.getByText(hoeren.items[0].explanation.german)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Your letter' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: /^Points for Writing/ })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Add the grade by AI' })).toHaveCount(0)
  await fitsTheScreen(page)
  await page.screenshot({ fullPage: true, path: 'test-results/mock-result.png' })
  expect((await page.request.get(`/en/exams/dtz-b1/mock/forms/${formNumber}/key`)).status()).toBe(200)

  // Among the results, beside the exams on paper.
  await page.goto('/en/exams/dtz-b1/results')
  const listed = page.getByRole('article', { name: `Kurzer Probesatz ${formNumber}` })
  await expect(listed.getByText('Mock exam')).toBeVisible()
  await expect(listed.getByRole('link', { name: `Result and answers: Kurzer Probesatz ${formNumber}` })).toHaveAttribute('href', `/en/exams/dtz-b1/mock/${mock}`)
  await fitsTheScreen(page)

  await page.goto('/bn/exams/dtz-b1/mock')
  await expect(page.getByRole('heading', { level: 1, name: 'মক পরীক্ষা' })).toBeVisible()
  await page.context().close()
})

test('Hören: leaving while the recording plays asks first, and back on the page it says which recording played meanwhile (#166)', async ({ browser }) => {
  test.slow()
  const page = await signIn(browser)
  await page.goto('/en/exams/dtz-b1/mock')
  const card = page.getByRole('region', { name: `Kurzer Probesatz ${formNumber}` })
  await card.getByRole('button', { name: `Begin practice exam ${formNumber}` }).click()
  await card.getByRole('button', { name: 'Yes, begin' }).click()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1\/mock\/\d+$/)
  const mockPage = page.url()
  const practise = page.getByRole('navigation', { name: 'Exam practice' }).getByRole('link', { name: 'Practise' })
  const ask = page.getByRole('dialog', { name: 'Leave while the recording plays?' })
  const isPlaying = () => page.evaluate(() => { const audio = document.querySelector('audio'); return audio !== null && !audio.paused })

  // Before the recording, a link just goes, and so does the way back here.
  await expect(page.getByText('Then the recording starts by itself.')).toBeVisible()
  await practise.click()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1\/practise$/)
  await page.goBack()
  await expect(page).toHaveURL(mockPage)

  // The recording starts by itself when the time to read is over (#170).
  await expect.poll(() => isPlaying().catch(() => false), { timeout: 20_000 }).toBe(true)

  // A link of the site asks; Escape stays, and the recording goes on.
  await practise.click()
  await expect(ask).toBeVisible()
  await expect(ask).toContainText('Recording 1 of 1 is playing. If you leave, it counts as played and does not play again.')
  await expect(ask.getByRole('button', { name: 'Stay' })).toBeFocused()
  await page.screenshot({ path: 'test-results/mock-leave-question.png' })
  await page.keyboard.press('Escape')
  await expect(ask).toBeHidden()
  expect(page.url()).toBe(mockPage)
  expect(await isPlaying()).toBe(true)

  // Back asks the same.
  await page.goBack()
  await expect(ask).toBeVisible()
  expect(page.url()).toBe(mockPage)
  await ask.getByRole('button', { name: 'Stay' }).click()
  await expect(ask).toBeHidden()
  expect(await isPlaying()).toBe(true)

  // Closing the tab or reloading: the browser asks its own question.
  const question = page.waitForEvent('dialog')
  await page.close({ runBeforeUnload: true })
  const asked = await question
  expect(asked.type()).toBe('beforeunload')
  await asked.dismiss()
  expect(page.isClosed()).toBe(false)
  expect(await isPlaying()).toBe(true)

  // Leaving after all: the recording is used up, and the page says so on return.
  await practise.click()
  await ask.getByRole('button', { name: 'Leave' }).click()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1\/practise$/)
  await page.goto(mockPage)
  await expect(page.getByText('Recording 1 of 1 played while you were away. It counts as played and does not play again.')).toBeVisible()
  await expect(page.getByText('All recordings have been played. Check your answers until Hören ends.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play' })).toHaveCount(0)
  await fitsTheScreen(page)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Hören' })).toBeVisible()
  await expect(page.getByText(/while you were away/)).toHaveCount(0)
  await page.context().close()
})

/** Begins a mock exam as a new learner, and opens its first recording; the page and the address of the mock. */
async function playingFirstRecording(browser: Browser, beforePlaying?: (page: Page, mockPage: string) => Promise<void>) {
  const page = await signIn(browser)
  await page.goto('/en/exams/dtz-b1/mock')
  const card = page.getByRole('region', { name: `Kurzer Probesatz ${formNumber}` })
  await card.getByRole('button', { name: `Begin practice exam ${formNumber}` }).click()
  await card.getByRole('button', { name: 'Yes, begin' }).click()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1\/mock\/\d+$/)
  const mockPage = page.url()
  await beforePlaying?.(page, mockPage)
  await expect
    .poll(() => page.evaluate(() => { const audio = document.querySelector('audio'); return audio !== null && !audio.paused }).catch(() => false), { timeout: 20_000 })
    .toBe(true)
  return { mockPage, page }
}

test('Hören: Back and Leave go back to the page before, however long it takes to come (#166)', async ({ browser }) => {
  test.slow()
  const { page } = await playingFirstRecording(browser, async (page, mockPage) => {
    // The mock exam, opened from another page of the site; that page answers slowly when Back comes to it.
    let asked = 0
    await page.route('**/en/exams/dtz-b1/practise', async (route) => {
      asked += 1
      if (asked > 1) await new Promise((resolve) => setTimeout(resolve, 2_000))
      await route.continue()
    })
    await page.goto('/en/exams/dtz-b1/practise')
    await page.goto(mockPage)
  })
  await page.goBack()
  const ask = page.getByRole('dialog', { name: 'Leave while the recording plays?' })
  await ask.getByRole('button', { name: 'Leave' }).click()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1\/practise$/, { timeout: 10_000 })
  // And it stays there.
  await page.waitForTimeout(1_000)
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1\/practise$/)
  await page.context().close()
})

test('Hören: after leaving by a change of language, one press of Back leaves the mock exam (#166)', async ({ browser }) => {
  test.slow()
  const { mockPage, page } = await playingFirstRecording(browser)
  await page.getByRole('combobox', { name: 'Interface language' }).selectOption('bn')
  const ask = page.getByRole('dialog', { name: 'Leave while the recording plays?' })
  await ask.getByRole('button', { name: 'Leave' }).click()
  await expect(page).toHaveURL(mockPage.replace('/en/', '/bn/'))
  await page.goBack()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1\/mock$/)
  await page.context().close()
})

test('Hören: after a recording has ended, one press of Back goes back (#166)', async ({ browser }) => {
  test.slow()
  const { page } = await playingFirstRecording(browser)
  // To its last half second.
  await page.evaluate(() => {
    const audio = document.querySelector('audio')!
    audio.currentTime = Math.max(0, audio.duration - 0.5)
  })
  await expect(page.getByText('All recordings have been played. Check your answers until Hören ends.')).toBeVisible({ timeout: 15_000 })
  await page.goBack()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1\/mock$/)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.context().close()
})

test('Hören: leaving by Back while the recording plays goes back, and the page says so on return (#166)', async ({ browser }) => {
  test.slow()
  const { mockPage, page } = await playingFirstRecording(browser)
  await page.goBack()
  const ask = page.getByRole('dialog', { name: 'Leave while the recording plays?' })
  await expect(ask).toBeVisible()
  await ask.getByRole('button', { name: 'Leave' }).click()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1\/mock$/)
  await page.goto(mockPage)
  await expect(page.getByText('Recording 1 of 1 played while you were away. It counts as played and does not play again.')).toBeVisible()
  // Back from here is Back as ever.
  await page.goBack()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1\/mock$/)
  await page.context().close()
})
