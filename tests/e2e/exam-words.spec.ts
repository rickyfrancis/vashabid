import { expect, test, type Browser, type Page } from '@playwright/test'
import { grants } from './support/grants'

/**
 * The exam words (#145) on the seed's invented exam word list: a quick check marks words as known, and with the exam
 * path on the next review brings the list words in path order. On a narrow phone.
 */
test.use({ viewport: { height: 740, width: 360 } })

const password = 'a-long-enough-password'
const BATCH_PATH = /^Batch path/

/** The seed list's first English meanings, by the German word the quick check shows. */
const meanings: Record<string, string> = { gehen: 'go', sein: 'be', wissen: 'know' }

async function account(browser: Browser, name: string, features: string[]) {
  const email = `${name}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  const context = await browser.newContext()
  try {
    const signedIn = await context.request.post('/api/users/login', { data: { email: 'admin@vashabid.local', password: 'change-me-in-development' } })
    expect(signedIn.ok()).toBe(true)
    const created = await context.request.post('/api/users', {
      data: { accountStatus: 'active', displayName: 'Exam learner', email, ...grants(features), password, role: 'learner', supportMode: 'en', uiLocale: 'en' },
    })
    expect(created.status()).toBe(201)
  } finally {
    await context.close()
  }
  return email
}

async function signIn(page: Page, email: string) {
  await page.goto('/en/login')
  await page.locator('input[name=email]').fill(email)
  await page.locator('input[name=password]').fill(password)
  await page.getByTestId('login-submit').click()
}

/**
 * An account with the exam area also gets phrase cards (#147): the seed's four exam phrases take four slots of the daily
 * new words, and their cards were made first, so they come first. Each is answered with the keyboard to reach the words.
 */
const PHRASE_CARDS = 4
async function pastPhraseCards(page: Page) {
  for (let number = 1; number <= PHRASE_CARDS; number += 1) {
    await expect(page.getByText(new RegExp(`^Card ${number} of`))).toBeVisible()
    await expect(page.getByText('Say it in German')).toBeVisible()
    await page.keyboard.press('Space')
    await page.keyboard.press('3')
  }
  await expect(page.getByText(new RegExp(`^Card ${PHRASE_CARDS + 1} of`))).toBeVisible()
  await expect(page.getByText('Say it in German')).toHaveCount(0)
}

async function fitsTheScreen(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
}

test('the quick check marks words as known, and the next review brings list words in path order', async ({ browser, page }) => {
  test.slow()
  await signIn(page, await account(browser, 'exam-words', ['dtz-b1', 'lid']))
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1$/)

  // Words in the exam navigation leads to the exam word list, with the review one tap away.
  await page.getByRole('navigation', { name: 'Exam practice' }).getByRole('link', { name: 'Words' }).click()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1\/words$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Words' })).toBeVisible()
  await expect(page.getByText('Learnt 0 of 22 words, 0 of them known words')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Review your words' })).toHaveAttribute('href', '/en/review')
  await fitsTheScreen(page)

  // A topic page: its words with meaning and learning stage.
  await page.getByRole('link', { name: /Gesundheit/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Gesundheit' })).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'die Angst' })).toContainText('fearNew')
  await fitsTheScreen(page)
  await page.getByRole('link', { name: 'All exam topics' }).click()

  // The exam path, off unless chosen.
  const examPath = page.getByRole('checkbox', { name: 'Learn new words from the exam word list' })
  await expect(examPath).not.toBeChecked()
  await examPath.check()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved.')).toBeVisible()

  // The quick check from the start: three ticks, one taken back again before going on.
  await page.getByRole('link', { name: 'Quick check from the start' }).click()
  const words = page.getByRole('group', { name: 'Tick the words you already know' })
  await expect(words.getByRole('checkbox')).toHaveCount(20)
  await fitsTheScreen(page)
  for (const word of ['sein', 'wissen', 'gehen', 'gut']) await words.getByRole('checkbox', { name: word }).check()
  await words.getByRole('checkbox', { name: 'gut' }).uncheck()
  await page.getByRole('button', { name: 'Go on' }).click()

  // Two of them are asked by meaning: the first answered right, the second wrong.
  const asked: string[] = []
  for (const number of [1, 2]) {
    const question = page.getByRole('heading', { name: new RegExp(`Question ${number} of 2`) })
    await expect(question).toBeFocused()
    const word = (await question.locator('[lang="de"]').textContent())!
    asked.push(word)
    const options = page.getByRole('region', { name: new RegExp(`Question ${number} of 2`) }).getByRole('listitem').getByRole('button')
    await expect(options).toHaveCount(3)
    const texts = await options.allTextContents()
    expect(texts).toContain(meanings[word])
    const choice = number === 1 ? meanings[word] : texts.find((text) => text !== meanings[word])!
    await options.filter({ hasText: new RegExp(`^${choice}$`) }).click()
  }
  await expect(page.getByRole('heading', { name: '2 words are now known words.' })).toBeFocused()
  await expect(page.getByRole('status').filter({ hasText: 'Not quite' })).toHaveText(`Not quite: the tick on ${asked[1]} was taken back.`)
  await fitsTheScreen(page)

  // The next group holds the rest of the list.
  await page.getByRole('button', { name: 'Next 20 words' }).click()
  await expect(words.getByRole('checkbox')).toHaveCount(2)
  await expect(words.getByRole('checkbox', { name: 'freuen' })).toBeVisible()
  await page.getByRole('button', { name: 'Go on' }).click()
  await expect(page.getByRole('heading', { name: 'No word became a known word.' })).toBeFocused()
  await page.getByRole('link', { name: 'Back to the exam topics' }).click()
  await expect(page.getByText('Learnt 2 of 22 words, 2 of them known words')).toBeVisible()

  // The next review: the list words not yet in the vocabulary, most frequent first. The word taken back comes first,
  // as it is more frequent than gut (rank 35); on the batch path it would be der (rank 1).
  await page.getByRole('link', { name: 'Review your words' }).click()
  // The phrase cards take their slots of the 20 new words a day.
  const preview = page.getByTestId('review-preview')
  await expect(preview).toContainText('16 new words today')
  await expect(preview).toContainText(`${PHRASE_CARDS} new phrase cards`)
  await page.getByRole('button', { name: 'Start review' }).click()
  await pastPhraseCards(page)
  const card = page.getByTestId('review-card')
  await expect(card.locator('[lang="de"]').first()).toHaveText(asked[1])
})

test('without the exam path the review keeps the batch path', async ({ browser, page }) => {
  await signIn(page, await account(browser, 'exam-words-off', ['dtz-b1', 'lid']))
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1$/)
  await page.goto('/en/settings')
  await page.getByRole('checkbox', { name: BATCH_PATH }).check()
  await page.getByTestId('learning-options-save').click()
  await expect(page.getByTestId('learning-options-saved')).toBeVisible()
  await page.goto('/en/review')
  await page.getByRole('button', { name: 'Start review' }).click()
  await pastPhraseCards(page)
  await expect(page.getByTestId('review-card').locator('[lang="de"]').first()).toHaveText('der / die / das')
})

test('nobody without the exam feature finds the Words page', async ({ browser, page }) => {
  await signIn(page, await account(browser, 'exam-words-none', []))
  for (const path of ['/en/exams/dtz-b1/words', '/en/exams/dtz-b1/words/wohnen', '/en/exams/dtz-b1/words/check']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
  }
})
