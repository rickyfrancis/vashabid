import { readFileSync } from 'node:fs'

import { expect, test, type APIRequestContext, type Browser, type Page, type Request } from '@playwright/test'
import { removeExamTask } from './support/exam-data'

/** Reading practice (#139) on a narrow phone: a task of each part, and exam conditions. */
test.use({ viewport: { height: 740, width: 360 } })

const password = 'a-long-enough-password'
const exampleTask = (part: number) => JSON.parse(readFileSync(`src/lib/exam-import/example/tasks/beispiel-lesen-${part}.json`, 'utf8'))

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

async function logIn(page: Page, email: string) {
  await page.goto('/en/login')
  await page.locator('input[name=email]').fill(email)
  await page.locator('input[name=password]').fill(password)
  await page.getByTestId('login-submit').click()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1$/)
}

async function signIn(browser: Browser, page: Page, name: string) {
  const email = `${name}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  await asAdmin(browser, async (request) => {
    const created = await request.post('/api/users', {
      data: { accountStatus: 'active', displayName: 'Exam learner', email, exams: ['dtz-b1', 'lid'], features: [], startPage: 'dtz-b1', password, role: 'learner', supportMode: 'en', uiLocale: 'en' },
    })
    expect(created.status()).toBe(201)
  })
  await logIn(page, email)
  return email
}

/** The example's reading tasks belong to its practice exam, except Teil 3: a test brings copies for practice. */
const tasks: Record<number, number> = {}
test.beforeAll(async ({ browser }) => {
  await asAdmin(browser, async (request) => {
    for (const part of [1, 2, 3, 4, 5]) {
      const { items, key, ...task } = exampleTask(part)
      expect(key).toBeTruthy()
      const created = await request.post('/api/exam-tasks', {
        data: {
          ...task,
          _status: 'published',
          items: items.map(({ options, ...item }: { options?: string[] }) => ({ ...item, ...(options ? { options: options.map((text) => ({ text })) } : {}) })),
          pool: 'practice',
        },
      })
      expect(created.status(), await created.text()).toBe(201)
      tasks[part] = (await created.json()).doc.id
    }
  })
})
test.afterAll(async ({ browser }) => {
  await asAdmin(browser, async (request) => {
    for (const id of Object.values(tasks)) await removeExamTask(request, id)
  })
})

async function fitsTheScreen(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
}

/**
 * Everything the browser receives, until `stop`. A response counts once it has arrived: the body of one the browser gave
 * up, as it does with links it fetched ahead, never comes.
 */
function listen(page: Page) {
  const bodies: Promise<string>[] = []
  const onFinished = (request: Request) => {
    if (!request.url().includes('/_next/static/')) bodies.push(request.response().then((response) => response?.text() ?? '').catch(() => ''))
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
  options?: string[]
  prompt?: string
  type: 'choice' | 'match' | 'true-false'
}

/** Answers with the keyboard, as a learner without a mouse would. */
async function answer(page: Page, part: number, number: number, item: Item, given: string) {
  if (part === 5) {
    await page.getByRole('combobox', { name: `Gap ${number}` }).selectOption(given)
  } else if (item.type === 'match') {
    await page.getByRole('combobox', { name: item.prompt }).selectOption(given)
  } else {
    const name = item.type === 'true-false' ? given : new RegExp(`^${given} `)
    const radio = page.getByRole('group', { name: item.prompt }).getByRole('radio', { name })
    await radio.focus()
    await page.keyboard.press('Space')
    await expect(radio).toBeChecked()
  }
}

for (const part of [1, 2, 3, 4, 5]) {
  test(`practises Lesen Teil ${part}, sees what was right and why, and nothing of that before`, async ({ browser, page }) => {
    const { items, texts, title } = exampleTask(part) as { items: Item[]; texts: { heading: string }[]; title: string }
    await signIn(browser, page, `reading-${part}`)
    const received = listen(page)
    await page.goto(`/en/exams/dtz-b1/practise/reading/${tasks[part]}`)
    await fitsTheScreen(page)
    await page.getByRole('button', { name: 'Practise' }).click()
    await expect(page).toHaveURL(/\/reading\/attempt\/\d+$/)
    await expect(page.getByRole('heading', { level: 1, name: `Lesen Teil ${part}` })).toBeVisible()
    await expect(page.getByRole('timer')).toHaveCount(0)
    await fitsTheScreen(page)
    await page.screenshot({ path: `test-results/reading-${part}-open.png` })

    // The first one wrong, the others right.
    const wrong = items[0].type === 'true-false' ? (items[0].answer === 'richtig' ? 'falsch' : 'richtig') : items[0].answer === 'a' ? 'b' : 'a'
    for (const [index, item] of items.entries()) await answer(page, part, index + 1, item, index === 0 ? wrong : item.answer)
    await expect(page.getByText(`${items.length} of ${items.length} answered`)).toBeVisible()
    await expect(page.getByText('Your answers are saved.')).toBeVisible()
    // The text is still in sight at the last item.
    if (part !== 5) await expect(page.getByRole('region', { name: part === 2 ? 'Ads' : 'Text' })).toBeInViewport({ ratio: 0.5 })
    await page.screenshot({ path: `test-results/reading-${part}-answered.png` })

    // The whole page once more, as its own document: the browser does not give the body of an action that leads elsewhere.
    await page.reload()
    await expect(page.getByText(`${items.length} of ${items.length} answered`)).toBeVisible()
    const before = await received()
    // It has the page and what the actions answered.
    expect(before).toContain(texts[0].heading)
    expect(before).toContain('"kind":"open"')
    for (const text of [title, ...items.flatMap(({ explanation }) => [explanation.english, explanation.german])]) {
      expect(before).not.toContain(text)
      expect(before).not.toContain(JSON.stringify(text).slice(1, -1))
      expect(before).not.toContain(JSON.stringify(JSON.stringify(text).slice(1, -1)).slice(1, -1))
    }
    // The field names of a checked attempt. Interface texts have some of these names, but hold words or other names.
    const leaks = /.{20}\\?"(?:checked|explanation|isRight|proves|results|right)\\?":(?:\{\\?"(?:\d|english)|\[|true|false|\\?"(?:[a-hx]|richtig|falsch)\\?").{20}/
    expect(before.match(leaks)?.[0]).toBeUndefined()

    await page.getByRole('button', { name: 'Check answers' }).click()
    await expect(page.getByRole('heading', { name: `${items.length - 1} of ${items.length} right` })).toBeFocused()
    await expect(page.getByRole('article')).toHaveCount(items.length)
    await expect(page.getByRole('article').first().getByText('Not right')).toBeVisible()
    for (const [index, { explanation }] of items.entries()) {
      await expect(page.getByRole('article').nth(index).getByText(explanation.english)).toBeVisible()
      await expect(page.getByRole('article').nth(index).getByText(explanation.german)).toBeVisible()
    }
    await fitsTheScreen(page)
    await page.screenshot({ fullPage: true, path: `test-results/reading-${part}-checked.png` })

    // After a reload the result is there again; and the search above does find it where it is.
    const receivedAfter = listen(page)
    await page.reload()
    await expect(page.getByRole('heading', { name: `${items.length - 1} of ${items.length} right` })).toBeVisible()
    expect((await receivedAfter()).match(leaks)).not.toBeNull()
  })
}

test('a word of the text can be tapped in practice', async ({ browser, page }) => {
  await signIn(browser, page, 'reading-words')
  await page.goto(`/en/exams/dtz-b1/practise/reading/${tasks[4]}`)
  await page.getByRole('button', { name: 'Practise' }).click()
  const word = page.getByRole('region', { name: 'Text' }).getByRole('button').first()
  await word.click()
  const panel = page.getByRole('region', { name: 'Meaning' })
  await expect(panel.getByRole('link', { name: /Word page/ })).toBeVisible()
  await fitsTheScreen(page)
  await page.screenshot({ path: 'test-results/reading-word.png' })
  await panel.getByRole('button', { name: 'Close' }).click()
  await expect(word).toBeFocused()
})

const secondsOn = async (page: Page) => {
  const [minutes, seconds] = (await page.getByRole('timer').innerText()).split(':').map(Number)
  return minutes * 60 + seconds
}

test('under exam conditions a reload and a lost connection cost no answer, and the clock goes on', async ({ browser, context, page }) => {
  await signIn(browser, page, 'reading-exam')
  await page.goto(`/en/exams/dtz-b1/practise/reading/${tasks[4]}`)
  await page.getByRole('button', { name: 'As in the exam' }).click()
  await expect(page.getByRole('timer')).toBeVisible()
  expect(await secondsOn(page)).toBeGreaterThan(400)
  await expect(page.getByRole('region', { name: 'Text' }).getByRole('button')).toHaveCount(0)
  await page.screenshot({ path: 'test-results/reading-exam.png' })

  const group = (index: number) => page.getByRole('group', { name: exampleTask(4).items[index].prompt })
  await group(0).getByRole('radio', { name: 'richtig' }).check()
  await expect(page.getByText('Your answers are saved.')).toBeVisible()
  await page.waitForTimeout(2000)
  const before = await secondsOn(page)
  await page.reload()
  await expect(group(0).getByRole('radio', { name: 'richtig' })).toBeChecked()
  expect(await secondsOn(page)).toBeLessThanOrEqual(before)

  await context.setOffline(true)
  await group(1).getByRole('radio', { name: 'falsch' }).check()
  await expect(page.getByText(/Not saved yet/)).toBeVisible()
  await context.setOffline(false)
  await expect(page.getByText('Your answers are saved.')).toBeVisible({ timeout: 10_000 })
  await page.reload()
  await expect(group(1).getByRole('radio', { name: 'falsch' })).toBeChecked()

  await page.getByRole('button', { name: 'Hand in' }).click()
  await page.getByRole('button', { name: 'Yes, hand in' }).click()
  await expect(page.getByRole('heading', { name: '2 of 3 right' })).toBeVisible()
})

test('when the time is over, the attempt is handed in by itself', async ({ browser, page }) => {
  await signIn(browser, page, 'reading-time')
  await page.goto(`/en/exams/dtz-b1/practise/reading/${tasks[3]}`)
  await page.getByRole('button', { name: 'As in the exam' }).click()
  await expect(page.getByRole('timer')).toBeVisible()
  await page.getByRole('radio', { name: 'falsch' }).check()
  await expect(page.getByText('Your answers are saved.')).toBeVisible()
  const attempt = page.url().match(/(\d+)$/)?.[1]
  await asAdmin(browser, async (request) => {
    const moved = await request.patch(`/api/exam-attempts/${attempt}`, { data: { deadline: new Date(Date.now() + 6000).toISOString() } })
    expect(moved.status()).toBe(200)
  })
  await page.reload()
  await expect(page.getByText('Time was up, so your answers were handed in.')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('heading', { name: '1 of 2 right' })).toBeVisible()
})

/** The page's requests about its answers get no answer at all, as on a very poor connection. */
const ANSWERS = '**/attempt/*/answers'
const hang = (page: Page) => page.route(ANSWERS, () => {})

test('requests that hang cost no answer, and one that misses the end is shown as not counted', async ({ browser, page }) => {
  test.setTimeout(120_000)
  await signIn(browser, page, 'reading-hang')
  await page.goto(`/en/exams/dtz-b1/practise/reading/${tasks[3]}`)
  await page.getByRole('button', { name: 'As in the exam' }).click()
  await expect(page.getByText('Your answers are saved.')).toBeVisible()
  const wrong = page.getByRole('radio', { name: 'falsch' })
  const option = page.getByRole('radio', { name: /^b / })

  await hang(page)
  await wrong.check()
  await expect(page.getByText(/Not saved yet/)).toBeVisible({ timeout: 15_000 })
  await page.unroute(ANSWERS)
  await expect(page.getByText('Your answers are saved.')).toBeVisible({ timeout: 15_000 })
  const attempt = page.url().match(/(\d+)$/)?.[1]
  await asAdmin(browser, async (request) => {
    const moved = await request.patch(`/api/exam-attempts/${attempt}`, { data: { deadline: new Date(Date.now() + 8000).toISOString() } })
    expect(moved.status()).toBe(200)
  })
  await page.reload()
  await expect(wrong).toBeChecked()
  await expect(page.getByText('Your answers are saved.')).toBeVisible()

  await hang(page)
  await option.check()
  await expect(page.getByText('1 answer may not have arrived in time.')).toBeVisible({ timeout: 25_000 })
  await expect(page.getByText(/tries again/)).toHaveCount(0)
  await page.unroute(ANSWERS)
  await expect(page.getByRole('heading', { name: '1 of 2 right' })).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText('1 of your answers did not arrive in time and does not count.')).toBeVisible()
  await expect(page.getByRole('article').nth(1)).toContainText('Not counted:b Die Wohnung öffnen lassen.')
  await page.screenshot({ fullPage: true, path: 'test-results/reading-late.png' })
})

test('when the session ends, the page keeps the answers and goes on after signing in elsewhere', async ({ browser, context, page }) => {
  const email = await signIn(browser, page, 'reading-session')
  await page.goto(`/en/exams/dtz-b1/practise/reading/${tasks[4]}`)
  await page.getByRole('button', { name: 'Practise' }).click()
  const answerOf = (index: number, name: string) => page.getByRole('group', { name: exampleTask(4).items[index].prompt }).getByRole('radio', { name })
  await answerOf(0, 'richtig').check()
  await expect(page.getByText('Your answers are saved.')).toBeVisible()

  await context.clearCookies()
  await answerOf(1, 'falsch').check()
  await expect(page.getByText(/You are not signed in any more\. Your answers stay on this page\./)).toBeVisible()
  await page.getByRole('button', { name: 'Check answers' }).click()
  await page.getByRole('button', { name: 'Yes, check' }).click()
  await expect(answerOf(1, 'falsch')).toBeChecked()
  await page.screenshot({ path: 'test-results/reading-signed-out.png' })

  const elsewhere = await context.newPage()
  await logIn(elsewhere, email)
  await expect(page.getByText('Your answers are saved.')).toBeVisible({ timeout: 10_000 })
  await page.reload()
  await expect(answerOf(0, 'richtig')).toBeChecked()
  await expect(answerOf(1, 'falsch')).toBeChecked()
})

test('what has the focus is in sight below the text, also when the text is made larger', async ({ browser, page }) => {
  await signIn(browser, page, 'reading-focus')
  await page.goto(`/en/exams/dtz-b1/practise/reading/${tasks[1]}`)
  await page.getByRole('button', { name: 'Practise' }).click()
  await page.getByRole('button', { name: 'More text' }).click()
  const top = async () => (await page.getByRole('region', { name: 'Text' }).boundingBox())!
  const navigation = (await page.getByRole('navigation', { name: 'Exam practice' }).boundingBox())!
  const inSight = async (name: string) => {
    await page.waitForTimeout(700)
    const focused = await page.evaluate(() => document.activeElement!.getBoundingClientRect().toJSON() as DOMRect)
    const text = await top()
    expect(focused.top, name).toBeGreaterThanOrEqual(text.y + text.height)
    expect(focused.bottom, name).toBeLessThanOrEqual(navigation.y)
  }
  const { items } = exampleTask(1) as { items: Item[] }
  for (const { prompt } of items) {
    await page.getByRole('group', { name: prompt }).getByRole('radio').first().focus()
    await inSight(`down to ${prompt}`)
  }
  for (const { prompt } of [...items].reverse()) {
    await page.getByRole('group', { name: prompt }).getByRole('radio').first().focus()
    await inSight(`up to ${prompt}`)
  }
})

for (const [scheme, chosen] of [['light', 'rgb(29, 78, 216)'], ['dark', 'rgb(147, 197, 253)']] as const) {
  test(`a chosen answer has the edge that marks it (${scheme})`, async ({ browser, page }) => {
    await page.emulateMedia({ colorScheme: scheme })
    await signIn(browser, page, `reading-edge-${scheme}`)
    await page.goto(`/en/exams/dtz-b1/practise/reading/${tasks[4]}`)
    await page.getByRole('button', { name: 'Practise' }).click()
    const group = page.getByRole('group', { name: exampleTask(4).items[0].prompt })

    await group.getByRole('radio', { name: 'richtig' }).check()

    const option = (name: string) => group.locator('label').filter({ has: page.getByRole('radio', { name }) })
    await expect(option('richtig')).toHaveCSS('border-top-color', chosen)
    await expect(option('falsch')).not.toHaveCSS('border-top-color', chosen)
  })
}

test('an answer given while the first request is still on its way is saved, and there after a reload (#170)', async ({ browser, page }) => {
  await signIn(browser, page, 'reading-first-sync')
  await page.goto(`/en/exams/dtz-b1/practise/reading/${tasks[4]}`)
  await page.getByRole('button', { name: 'As in the exam' }).click()
  await expect(page.getByRole('timer')).toBeVisible()
  // The request the page sends as it opens is held until the answer is given.
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  let asked = 0
  await page.route(ANSWERS, async (route) => {
    asked += 1
    if (asked === 1) await held
    await route.continue()
  })
  await page.reload()
  await expect.poll(() => asked).toBe(1)
  const radio = page.getByRole('group', { name: exampleTask(4).items[0].prompt }).getByRole('radio', { name: 'richtig' })
  await radio.check()
  await expect(page.getByText('Saving…')).toBeVisible()
  release()
  await expect(page.getByText('Your answers are saved.')).toBeVisible()
  await page.reload()
  await expect(radio).toBeChecked()
})
