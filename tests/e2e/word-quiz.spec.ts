import AxeBuilder from '@axe-core/playwright'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/** The quiz at the end of a word page (#224, #274), for a visitor on the seed's words. */

const quizOf = (page: Page) => page.getByRole('main').getByRole('region', { name: 'Practise this word' })
const question = (page: Page, name: string) => quizOf(page).getByRole('group', { exact: true, name })
const nounQuestions = ['Meaning', 'Article', 'Case', 'Fill the gap', 'Sentence order', 'Listening']

/** Places the words still left in the order they stand in: almost never the sentence's. */
async function placeAll(page: Page) {
  const words = question(page, 'Sentence order').getByRole('list', { name: 'Words to place' }).getByRole('button')
  // The quiz arrives after the top of the page, and `all()` doesn't wait for it.
  await expect(words).not.toHaveCount(0)
  for (const word of await words.all()) {
    if ((await word.getAttribute('aria-pressed')) === 'false') await word.click()
    await expect(word).toHaveAttribute('aria-pressed', 'true')
  }
}

const titles = (page: Page) => quizOf(page).getByRole('heading', { level: 3 })

test("a noun's quiz asks six questions, checked one by one, with the right answer and a sum", async ({ page }) => {
  await page.goto('/en/words/die-frau')
  await expect(quizOf(page)).toContainText("your answers don't change your reviews")
  await expect(titles(page)).toHaveText(nounQuestions)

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

  const caseForm = question(page, 'Case')
  await expect(caseForm).toContainText('Write Frau with its definite article')
  await caseForm.getByRole('textbox', { name: 'Article and noun' }).fill('die Frau')
  await caseForm.getByRole('textbox').press('Enter')
  // die Frau is never the answer: only forms that differ from the nominative are asked.
  await expect(caseForm.getByRole('status')).toHaveText(/^Not right\. The answer is (der Frau|den Frauen)\.$/)
  const form = (await caseForm.getByRole('status').textContent())!.match(/is (.+)\.$/)![1]
  await caseForm.getByRole('button', { name: 'Try again' }).click()
  await caseForm.getByRole('textbox').fill(form)
  await caseForm.getByRole('textbox').press('Enter')

  const gap = question(page, 'Fill the gap')
  await gap.getByRole('textbox', { name: 'Missing word' }).fill('nichts')
  await gap.getByRole('textbox').press('Enter')
  const verdict = await gap.getByRole('status').textContent()
  const answer = verdict!.match(/^Not right\. The answer is (.+)\.$/)![1]
  await gap.getByRole('button', { name: 'Try again' }).click()
  await gap.getByRole('textbox').fill(answer)
  await gap.getByRole('textbox').press('Enter')
  await expect(gap.getByRole('status')).toHaveText(`Right. The answer is ${answer}.`)

  const order = question(page, 'Sentence order')
  await order.getByRole('button', { name: 'Check' }).click()
  await expect(order.getByRole('status')).toHaveText('Place every word first.')
  await placeAll(page)
  await order.getByRole('button', { name: 'Check' }).click()
  await expect(order.getByRole('status')).toContainText("The example's order is: ")

  const listening = question(page, 'Listening')
  await expect(quizOf(page)).not.toContainText('of 5 right')
  await listening.getByRole('textbox', { name: 'The word you hear' }).fill('Frau')
  await listening.getByRole('button', { name: 'Check' }).click()
  await expect(listening.getByRole('status')).toHaveText('Right. The answer is die Frau.')
  await expect(listening.getByRole('link', { name: /Wikimedia Commons/ })).toBeVisible()
  await expect(quizOf(page)).toContainText('5 of 5 right.')
})

test('the quiz is the same after a reload, and stands before the outside links', async ({ page }) => {
  await page.goto('/en/words/die-frau')
  await expect(titles(page)).toHaveCount(6)
  const shown = await quizOf(page).innerText()
  await page.reload()
  await expect(titles(page)).toHaveCount(6)
  expect(await quizOf(page).innerText()).toBe(shown)

  const order = await page.getByRole('main').getByRole('heading', { level: 2 }).allTextContents()
  expect(order.indexOf('Practise this word')).toBe(order.length - 2)
})

test('a verb has no article question, and German letters write into its gap', async ({ page }) => {
  await page.goto('/en/words/gehen')
  await expect(titles(page)).toHaveText(['Meaning', 'Case', 'Fill the gap', 'Sentence order', 'Listening'])

  const gap = question(page, 'Fill the gap')
  await gap.getByRole('textbox').fill('g')
  await gap.getByRole('toolbar', { name: 'German letters' }).getByRole('button', { name: 'ä' }).click()
  await expect(gap.getByRole('textbox')).toHaveValue('gä')
  await expect(gap.getByRole('textbox')).toBeFocused()
})

test('a sentence is put in order by keyboard; the right order is right', async ({ page }) => {
  await page.goto('/en/words/die-frau')
  const order = question(page, 'Sentence order')
  await placeAll(page)
  await order.getByRole('button', { name: 'Check' }).click()
  const verdict = (await order.getByRole('status').textContent())!
  const sentence = verdict.match(/^The example's order is: (.+?[.!?]) Compare it/)![1]
  await order.getByRole('button', { name: 'Try again' }).press('Enter')

  for (const word of sentence.slice(0, -1).split(' ').slice(1)) {
    const button = order.getByRole('button', { exact: true, name: word, pressed: false }).first()
    await button.focus()
    await page.keyboard.press('Space')
  }
  await expect(order.getByRole('group', { name: 'Your sentence' })).toHaveText(sentence)

  await order.getByRole('button', { name: 'Check' }).press('Enter')
  await expect(order.getByRole('status')).toHaveText(`Right: ${sentence}`)
})

test('a two-way preposition takes both cases', async ({ page }) => {
  await page.goto('/en/words/in')
  const grammaticalCase = question(page, 'Case')
  await expect(grammaticalCase).toContainText('Which case does in take as a preposition?')
  await grammaticalCase.getByRole('radio', { name: 'Akkusativ oder Dativ' }).check()
  await grammaticalCase.getByRole('button', { name: 'Check' }).click()
  await expect(grammaticalCase.getByRole('status')).toHaveText('Right. The answer is Akkusativ oder Dativ.')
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
  await expect(quiz.getByRole('heading', { level: 3 })).toHaveText(['অর্থ', 'আর্টিকেল', 'কারক', 'ফাঁকা ঘর পূরণ', 'বাক্যের ক্রম', 'শোনা'])
})

for (const colorScheme of ['light', 'dark'] as const) {
  test(`fits a 360 px screen with 44 px targets and no axe violations (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme })
    await page.setViewportSize({ height: 800, width: 360 })
    await page.goto('/en/words/die-frau')
    // The sentence is a group in its question.
    await expect(titles(page)).toHaveCount(6)
    await question(page, 'Article').getByRole('radio', { name: 'der' }).check()
    await question(page, 'Article').getByRole('button', { name: 'Check' }).click()
    await placeAll(page)
    await question(page, 'Sentence order').getByRole('button', { name: 'Check' }).click()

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
