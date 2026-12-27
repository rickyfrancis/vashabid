import { readFileSync } from 'node:fs'

import { expect, test, type APIRequestContext, type Browser, type Page, type Request } from '@playwright/test'
import { removeExamTask } from './support/exam-data'

/**
 * Listening practice (#146) on a narrow phone, with the example's short recordings: a task of each part of Hören, one
 * under exam conditions with a reload while it plays, and a dictation. No speech model runs here.
 */
// Without a tap on the page itself, a browser may refuse to play by itself: this one is told it may (#170).
test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] }, viewport: { height: 740, width: 360 } })

const password = 'a-long-enough-password'
const exampleTask = (part: number) => JSON.parse(readFileSync(`src/lib/exam-import/example/tasks/beispiel-hoeren-${part}.json`, 'utf8'))
const manifest = JSON.parse(readFileSync('src/lib/exam-import/example/audio/manifest.json', 'utf8')) as {
  tasks: Record<string, { sentences: { text: string }[] }>
}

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

async function signIn(browser: Browser, page: Page, name: string) {
  const email = `${name}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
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

/**
 * The tasks of each part. Teil 4 of the example belongs to its practice exam: a test brings a copy for practice, with the
 * same transcript and so the same recording.
 */
const tasks: Record<number, number> = {}
let copy: number | null = null
test.beforeAll(async ({ browser }) => {
  await asAdmin(browser, async (request) => {
    for (const part of [1, 2, 3, 4]) {
      const found = await request.get(`/api/exam-tasks?depth=0&where[importKey][equals]=beispiel-hoeren-${part}`)
      const [doc] = (await found.json()).docs
      expect(doc, `beispiel-hoeren-${part} is seeded`).toBeTruthy()
      tasks[part] = doc.id
    }
    const stored = await (await request.get(`/api/exam-tasks/${tasks[4]}?depth=0`)).json()
    const task = JSON.parse(JSON.stringify(stored), (key, value) => (['createdAt', 'id', 'importKey', 'updatedAt'].includes(key) ? undefined : value))
    const created = await request.post('/api/exam-tasks', { data: { ...task, _status: 'published', pool: 'practice' } })
    expect(created.status(), await created.text()).toBe(201)
    copy = (await created.json()).doc.id
    tasks[4] = copy!
  })
})
test.afterAll(async ({ browser }) => {
  if (copy !== null) await asAdmin(browser, (request) => removeExamTask(request, copy!))
})

async function fitsTheScreen(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
}

/** Everything the browser receives, until `stop`, but the recording. */
function listen(page: Page) {
  const bodies: Promise<string>[] = []
  const onFinished = (request: Request) => {
    if (!/\/_next\/static\/|\/audio$/.test(request.url())) bodies.push(request.response().then((response) => response?.text() ?? '').catch(() => ''))
  }
  page.on('requestfinished', onFinished)
  return async () => {
    await page.waitForLoadState('networkidle')
    page.off('requestfinished', onFinished)
    return (await Promise.all(bodies)).join('\n')
  }
}

interface Item {
  answer: string
  explanation: { english: string; german: string }
  prompt?: string
  type: 'choice' | 'match' | 'true-false'
}

async function answer(page: Page, number: number, item: Item, given: string) {
  if (item.type === 'match') {
    await page.getByRole('combobox', { name: `${number}. Person ${number}` }).selectOption(given)
    return
  }
  const name = item.type === 'true-false' ? given : new RegExp(`^${given} `)
  const radio = page.getByRole('group', { name: item.prompt }).getByRole('radio', { name })
  await radio.focus()
  await page.keyboard.press('Space')
  await expect(radio).toBeChecked()
}

/** It plays: the browser took the recording, loaded whole into the page. */
async function plays(page: Page, within = page.getByRole('region', { name: 'Recording' })) {
  await within.getByRole('button', { name: 'Play' }).click()
  await expect(within.getByRole('button', { name: 'Pause' })).toBeVisible()
  await within.getByRole('button', { name: 'Pause' }).click()
}

for (const part of [1, 2, 3, 4]) {
  test(`practises Hören Teil ${part}: plays the recording, answers, and sees what was right with the transcript, and nothing of that before`, async ({
    browser,
    page,
  }) => {
    const { items, title, transcript } = exampleTask(part) as { items: Item[]; title: string; transcript: { turns: { text: string }[] } }
    await signIn(browser, page, `listening-${part}`)
    const received = listen(page)
    await page.goto(`/en/exams/dtz-b1/practise/listening/${tasks[part]}`)
    await page.getByRole('button', { name: 'Practise' }).click()
    await expect(page).toHaveURL(/\/listening\/attempt\/\d+$/)
    await expect(page.getByRole('heading', { level: 1, name: `Hören Teil ${part}` })).toBeVisible()
    await plays(page)
    const recording = page.getByRole('region', { name: 'Recording' })
    for (const name of ['Back 5 seconds', 'From the start', 'Slower']) await expect(recording.getByRole('button', { name })).toBeVisible()
    if (part === 4) await expect(page.getByRole('list', { name: 'Statements' }).getByText('Example')).toBeVisible()
    await fitsTheScreen(page)
    await page.screenshot({ path: `test-results/listening-${part}-open.png` })

    const wrong = items[0].type === 'true-false' ? (items[0].answer === 'richtig' ? 'falsch' : 'richtig') : items[0].answer === 'a' ? 'c' : 'a'
    for (const [index, item] of items.entries()) await answer(page, index + 1, item, index === 0 ? wrong : item.answer)
    await expect(page.getByText('Your answers are saved.')).toBeVisible()
    // The player stays in sight above the last item.
    await expect(recording).toBeInViewport()

    await page.reload()
    const before = await received()
    expect(before).toContain('"kind":"open"')
    for (const text of [title, ...items.flatMap(({ explanation }) => [explanation.english, explanation.german]), ...transcript.turns.map(({ text }) => text)]) {
      expect(before).not.toContain(JSON.stringify(text).slice(1, -1).slice(0, 60))
    }

    await page.getByRole('button', { name: 'Check answers' }).click()
    await expect(page.getByRole('heading', { name: `${items.length - 1} of ${items.length} right` })).toBeFocused()
    for (const { explanation } of items) await expect(page.getByText(explanation.german)).toBeVisible()
    const shown = page.getByRole('region', { name: 'Transcript' })
    await expect(shown.getByText(transcript.turns[0].text.slice(0, 30))).toBeVisible()
    await fitsTheScreen(page)
    await page.screenshot({ fullPage: true, path: `test-results/listening-${part}-checked.png` })
  })
}

test('under exam conditions: time to read, the recording once, and not again after a reload while it plays', async ({ browser, page }) => {
  await signIn(browser, page, 'listening-exam')
  await page.goto(`/en/exams/dtz-b1/practise/listening/${tasks[1]}`)
  await expect(page.getByText(/^0:10 to read, the recording once/)).toBeVisible()
  await page.getByRole('button', { name: 'As in the exam' }).click()
  await expect(page.getByText(/^Read the questions: 0:\d\d$/)).toBeVisible()
  await expect(page.getByRole('timer')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play' })).toHaveCount(0)
  await page.screenshot({ path: 'test-results/listening-exam-reading.png' })

  // The recording starts by itself when the time to read is over (#170): no tap, a count-down on the way.
  await expect(page.getByText(/^The recording starts by itself in \d seconds?$/)).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText('Listen. The recording plays once.')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('button', { name: 'Play' })).toHaveCount(0)
  for (const name of ['Pause', 'Back 5 seconds', 'From the start', 'Slower']) await expect(page.getByRole('button', { name })).toHaveCount(0)
  await page.waitForTimeout(1500)
  const attempt = page.url().match(/(\d+)$/)?.[1]

  await page.reload()
  await expect(page.getByText('The recording has been played. Answer now.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play' })).toHaveCount(0)
  expect((await page.request.get(`/en/exams/dtz-b1/practise/listening/attempt/${attempt}/audio`)).status()).toBe(404)
  await fitsTheScreen(page)

  const [item] = exampleTask(1).items as Item[]
  await answer(page, 1, item, item.answer)
  await expect(page.getByText('Your answers are saved.')).toBeVisible()
  await page.getByRole('button', { name: 'Hand in' }).click()
  await expect(page.getByRole('heading', { name: '1 of 1 right' })).toBeVisible()
})

test('a checked task of Hören 1 gives its sentences for dictation, each with its clip, checked word by word', async ({ browser, page }) => {
  const [sentence] = manifest.tasks['beispiel-hoeren-1'].sentences.map(({ text }) => text)
  await signIn(browser, page, 'dictation')
  await page.goto('/en/exams/dtz-b1/practise/dictation')
  await expect(page.getByText(/^Nothing for dictation yet/)).toBeVisible()

  await page.goto(`/en/exams/dtz-b1/practise/listening/${tasks[1]}`)
  await page.getByRole('button', { name: 'Practise' }).click()
  await page.getByRole('button', { name: 'Check answers' }).click()
  await page.getByRole('button', { name: 'Yes, check' }).click()
  await page.getByRole('link', { name: 'Practise its sentences as dictation' }).click()
  await expect(page).toHaveURL(/\/dictation\/\d+$/)

  const first = page.getByRole('region', { name: 'Sentence 1' })
  await plays(page, first)
  await first.getByRole('button', { name: 'Slower' }).click()
  // The first word in small letters is only a hint; nouns keep their capitals (#166).
  await first.getByRole('textbox', { name: 'What you hear' }).fill(sentence[0].toLowerCase() + sentence.slice(1))
  await first.getByRole('button', { name: 'Check' }).click()
  await expect(first.getByText('Right', { exact: true })).toBeVisible()
  await expect(first.getByText(sentence, { exact: true })).toBeVisible()
  await expect(first.getByRole('list', { name: 'Word by word' }).getByText(/capital or small letter/).first()).toBeVisible()
  await fitsTheScreen(page)
  await page.screenshot({ fullPage: true, path: 'test-results/dictation.png' })

  await page.goto('/en/exams/dtz-b1/practise/dictation')
  await expect(page.getByRole('link', { name: /Hören Teil 1/ })).toContainText('1 of 2 sentences right')
})
