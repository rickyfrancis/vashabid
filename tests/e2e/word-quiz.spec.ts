import AxeBuilder from '@axe-core/playwright'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/** The quiz at the end of a word page (#224), for a visitor on the seed's words. */

const quizOf = (page: Page) => page.getByRole('main').getByRole('region', { name: 'Practise this word' })
const questionsOf = (page: Page) => quizOf(page).getByRole('group')
const question = (page: Page, name: string) => quizOf(page).getByRole('group', { exact: true, name })
const titles = (page: Page) => quizOf(page).getByRole('heading', { level: 3 })

test("a noun's quiz asks four questions, checked one by one, with the right answer and a sum", async ({ page }) => {
  await page.goto('/en/words/die-frau')
  await expect(quizOf(page)).toContainText("your answers don't change your reviews")
  await expect(titles(page)).toHaveText(['Meaning', 'Article', 'Fill the gap', 'Listening'])

  // Nothing is loaded before play, and nothing names the word.
  const audio = question(page, 'Listening').locator('audio')
  await expect(audio).toHaveAttribute('preload', 'none')
  await expect(audio).toHaveAttribute('aria-label', 'Recording of the word to write')
  await expect(question(page, 'Listening').getByRole('link')).toHaveCount(0)

  const meaning = question(page, 'Meaning')
  await expect(meaning.getByRole('radio')).toHaveCount(4)
  await meaning.getByRole('radio', { exact: true, name: 'woman' }).check()
  await meaning.getByRole('button', { name: 'Check' }).click()
  await expect(meaning.getByRole('status')).toHaveText('Right. The answer is woman.')

  // By keyboard: a choice, Enter, and the button offers to try again.
  const article = question(page, 'Article')
  await article.getByRole('radio', { name: 'der' }).focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('Enter')
  await expect(article.getByRole('status')).toHaveText('Not right. The answer is die.')
  await article.getByRole('button', { name: 'Try again' }).press('Enter')
  await expect(article.getByRole('button', { name: 'Check' })).toBeFocused()

  await article.getByRole('radio', { name: 'die' }).check()
  await article.getByRole('button', { name: 'Check' }).click()

  const gap = question(page, 'Fill the gap')
  await gap.getByRole('textbox', { name: 'Missing word' }).fill('nichts')
  await gap.getByRole('textbox').press('Enter')
  const verdict = await gap.getByRole('status').textContent()
  const answer = verdict!.match(/^Not right\. The answer is (.+)\.$/)![1]
  await gap.getByRole('button', { name: 'Try again' }).click()
  await gap.getByRole('textbox').fill(answer)
  await gap.getByRole('textbox').press('Enter')
  await expect(gap.getByRole('status')).toHaveText(`Right. The answer is ${answer}.`)

  const listening = question(page, 'Listening')
  await expect(quizOf(page)).not.toContainText('of 4 right')
  await listening.getByRole('textbox', { name: 'The word you hear' }).fill('Frau')
  await listening.getByRole('button', { name: 'Check' }).click()
  await expect(listening.getByRole('status')).toHaveText('Right. The answer is die Frau.')
  await expect(listening.getByRole('link', { name: /Wikimedia Commons/ })).toBeVisible()
  await expect(quizOf(page)).toContainText('4 of 4 right.')
})

test('the quiz is the same after a reload, and stands before the outside links', async ({ page }) => {
  await page.goto('/en/words/die-frau')
  await expect(titles(page)).toHaveCount(4)
  const shown = await quizOf(page).innerText()
  await page.reload()
  await expect(titles(page)).toHaveCount(4)
  expect(await quizOf(page).innerText()).toBe(shown)

  const order = await page.getByRole('main').getByRole('heading', { level: 2 }).allTextContents()
  expect(order.indexOf('Practise this word')).toBe(order.length - 2)
})

test('a verb has no article question, and German letters write into its gap', async ({ page }) => {
  await page.goto('/en/words/gehen')
  await expect(titles(page)).toHaveText(['Meaning', 'Fill the gap', 'Listening'])

  const gap = question(page, 'Fill the gap')
  await gap.getByRole('textbox').fill('g')
  await gap.getByRole('toolbar', { name: 'German letters' }).getByRole('button', { name: 'ä' }).click()
  await expect(gap.getByRole('textbox')).toHaveValue('gä')
  await expect(gap.getByRole('textbox')).toBeFocused()
})

test('answering sends no request and stores nothing', async ({ page }) => {
  await page.goto('/en/words/die-frau')
  await quizOf(page).scrollIntoViewIfNeeded()
  await question(page, 'Listening').scrollIntoViewIfNeeded()
  await page.waitForLoadState('networkidle')
  const stored = () => page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]))
  const before = await stored()
  const sent: string[] = []
  page.on('request', (request) => sent.push(`${request.method()} ${request.url()}`))

  await question(page, 'Article').getByRole('radio', { name: 'die' }).check()
  await question(page, 'Article').getByRole('button', { name: 'Check' }).click()
  await question(page, 'Listening').getByRole('textbox').fill('Frau')
  await question(page, 'Listening').getByRole('textbox').press('Enter')
  await expect(question(page, 'Listening').getByRole('status')).toContainText('Right.')

  expect(sent).toEqual([])
  expect(await stored()).toBe(before)
})

test('in Bangla', async ({ page }) => {
  await page.goto('/bn/words/die-frau')
  const quiz = page.getByRole('main').getByRole('region', { name: 'এই শব্দটি অনুশীলন করুন' })
  await expect(quiz.getByRole('heading', { level: 3 })).toHaveText(['অর্থ', 'আর্টিকেল', 'ফাঁকা ঘর পূরণ', 'শোনা'])
})

for (const colorScheme of ['light', 'dark'] as const) {
  test(`fits a 360 px screen with 44 px targets and no axe violations (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme })
    await page.setViewportSize({ height: 800, width: 360 })
    await page.goto('/en/words/die-frau')
    await expect(questionsOf(page)).toHaveCount(4)
    await question(page, 'Article').getByRole('radio', { name: 'der' }).check()
    await question(page, 'Article').getByRole('button', { name: 'Check' }).click()

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    for (const target of await quizOf(page).locator('button, label:has(input), input[type="text"], audio').all()) {
      expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    }
    const { violations } = await new AxeBuilder({ page }).include('section[aria-labelledby="word-quiz-title"]').analyze()
    expect(violations).toEqual([])
  })
}

test.describe("what the seed's words don't have", () => {
  // The admin's session makes it, and takes it back.
  test.describe.configure({ mode: 'serial' })
  let admin: APIRequestContext

  test.beforeAll(async ({ playwright, baseURL }) => {
    admin = await playwright.request.newContext({ baseURL })
    const signedIn = await admin.post('/api/users/login', {
      data: { email: 'admin@vashabid.local', password: 'change-me-in-development' },
    })
    expect(signedIn.status()).toBe(200)
  })

  test.afterAll(async () => {
    await admin.dispose()
  })

  test('a word without data for any question has no quiz', async ({ page }) => {
    const slug = `ohnedaten-${Date.now()}`
    const created = await admin.post('/api/words', {
      data: {
        _status: 'published',
        cefrLevel: 'A1',
        english: { meanings: [{ meaning: 'nothing to ask' }] },
        headword: slug,
        lemma: slug,
        slug,
        wordType: 'particle',
      },
    })
    expect(created.status()).toBe(201)
    const { id } = (await created.json()).doc

    try {
      await page.goto(`/en/words/${slug}`)
      await expect(page.getByRole('main').getByRole('heading', { level: 2, name: 'Meaning and use' })).toBeVisible()
      await expect(quizOf(page)).toHaveCount(0)
    } finally {
      expect.soft((await admin.delete(`/api/words/${id}?overrideLock=true`)).status()).toBe(200)
    }
  })

  test('with "hide vulgar and offensive words" on, no option comes from a hidden word', async ({ page }) => {
    // The seed has six conjunctions and no vulgar word: with three of them
    // vulgar for the test, "und" has only two other words to take options from.
    const ids: number[] = []
    for (const slug of ['dass', 'aber', 'wenn']) {
      const found = await (await admin.get(`/api/words?where[slug][equals]=${slug}&depth=0`)).json()
      ids.push(found.docs[0].id)
    }
    const label = async (usageLabels: string[]) => {
      for (const id of ids) expect((await admin.patch(`/api/words/${id}`, { data: { usageLabels } })).status()).toBe(200)
    }

    try {
      await label(['vulgar'])
      await page.goto('/en/words/und')
      await expect(question(page, 'Meaning').getByRole('radio')).toHaveCount(4)

      await page.goto('/en/settings')
      await page.getByRole('checkbox', { name: /^Hide vulgar and offensive words/ }).check()
      await page.getByTestId('learning-options-save').click()
      await expect(page.getByTestId('learning-options-saved')).toBeVisible()
      await page.goto('/en/words/und')

      await expect(question(page, 'Listening')).toBeVisible()
      await expect(question(page, 'Meaning')).toHaveCount(0)
    } finally {
      await label([])
    }
  })
})
