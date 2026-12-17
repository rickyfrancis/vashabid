import { expect, test, type Page } from '@playwright/test'

import bnMessages from '../../messages/bn.json' with { type: 'json' }
import enMessages from '../../messages/en.json' with { type: 'json' }
import fixtureWords from '../../src/lib/worter-import/fixture/words.json' with { type: 'json' }

/**
 * The placement test (#56) on the seed fixture, whose words lie in batches 1,
 * 2, 3, 4, 6, 39 and 74. The learners here look their answers up in it.
 */
const words = fixtureWords as { batch: number; englishTerms: string[]; headword: string }[]
const lastBatch = Math.max(...words.map(({ batch }) => batch))
const messages = { bn: bnMessages, en: enMessages }
const locales = ['en', 'bn'] as const

const PASSWORD = 'a-long-enough-password'

const batchField = (page: Page) => page.getByTestId('learning-options-batch')

/** Answers every question: right for words of batches 1 to `known`, otherwise "I don't know". */
async function takeTest(
  page: Page,
  locale: (typeof locales)[number],
  known: number,
  choose = (index: number) =>
    page.getByTestId('placement-test-options').getByRole('button').nth(index).click(),
) {
  const asked: string[] = []
  const headword = page.getByTestId('placement-test-headword')
  const suggestion = page.getByTestId('placement-test-suggestion')
  for (let number = 1; ; number++) {
    const progress = messages[locale].PlacementTest.progress
      .replace('{number}', String(number))
      .replace('{max}', '30')
    await expect(page.getByText(progress, { exact: true }).or(suggestion)).toBeVisible()
    if (await suggestion.isVisible()) return asked

    const shown = await headword.innerText()
    asked.push(shown)
    const options = await page.getByTestId('placement-test-options').getByRole('button').allInnerTexts()
    expect(options).toHaveLength(4)
    // Two words can be written alike (sein: be, his); the options tell which one is asked.
    const isRight = (option: string) => (entry: (typeof words)[number]) =>
      entry.headword === shown && entry.englishTerms.includes(option)
    const rights = options.filter((option) => words.some(isRight(option)))
    expect(rights, `${shown}: ${options.join(', ')}`).toHaveLength(1)
    const right = options.indexOf(rights[0])
    const word = words.find(isRight(rights[0]))!

    if (word.batch <= known) await choose(right)
    else await page.getByTestId('placement-test-unknown').click()
  }
}

for (const locale of locales) {
  const t = messages[locale]

  test(`a new learner takes the test in onboarding and saves the suggested starting batch (${locale})`, async ({
    page,
  }) => {
    const email = `placement-${locale}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`
    await page.goto(`/${locale}/signup`)
    await page.getByRole('textbox', { name: t.Auth.displayNameLabel }).fill('Placement Learner')
    await page.getByRole('textbox', { name: t.Auth.emailLabel }).fill(email)
    await page.getByLabel(t.Auth.passwordLabel).fill(PASSWORD)
    await page.getByTestId('signup-submit').click()
    await expect(page.getByTestId('onboarding-form')).toBeVisible()

    // Entries made before the test are still there after it.
    const goal = page.getByRole('combobox', { name: t.Onboarding.goalLabel })
    await goal.selectOption('work')
    await page.getByTestId('learning-option-grammarPath').uncheck()

    await page.getByRole('button', { name: t.PlacementTest.open }).click()
    const asked = await takeTest(page, locale, lastBatch)
    expect(asked.length).toBeLessThanOrEqual(30)
    expect(new Set(asked).size).toBe(asked.length)
    await expect(page.getByTestId('placement-test-words-before')).toContainText(t.PlacementTest.becomeKnown)
    await page.getByTestId('placement-test-accept').click()

    await expect(page.getByTestId('placement-test')).toBeHidden()
    await expect(batchField(page)).toHaveValue(String(lastBatch))
    await expect(goal).toHaveValue('work')
    await expect(page.getByTestId('learning-option-grammarPath')).not.toBeChecked()

    // Accepting saved nothing: the vocabulary is still empty.
    const other = await page.context().newPage()
    await other.goto(`/${locale}/batches/1`)
    await expect(other.getByTestId('batch-progress')).toContainText(/(^|\D)0\/100/)

    await page.getByTestId('onboarding-submit').click()
    await expect(page).toHaveURL(new RegExp(`/${locale}$`))
    await page.goto(`/${locale}/settings`)
    await expect(batchField(page)).toHaveValue(String(lastBatch))
    await other.reload()
    await expect(other.getByTestId('batch-progress')).toContainText('100/100')
  })

  test(`a visitor finds and saves their current batch in settings, on a phone (${locale})`, async ({ page }) => {
    await page.setViewportSize({ height: 740, width: 360 })
    await page.goto(`/${locale}/settings`)
    await page.getByTestId('learning-option-comprehensibleInput').check()

    await page.getByRole('button', { name: t.PlacementTest.open }).click()
    await takeTest(page, locale, 3)
    await expect(page.getByTestId('placement-test-words-before')).not.toContainText(t.PlacementTest.becomeKnown)
    const box = (await page.getByTestId('placement-test').boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(360)

    const suggested = /\d+/.exec(await page.getByTestId('placement-test-suggestion').innerText())![0]
    expect(Number(suggested)).toBeGreaterThan(1)
    expect(Number(suggested)).toBeLessThanOrEqual(4)
    await page.getByTestId('placement-test-accept').click()
    await expect(batchField(page)).toHaveValue(suggested)
    await expect(page.getByTestId('placement-test-filled-in')).toBeVisible()

    await page.getByTestId('learning-options-save').click()
    await expect(page.getByTestId('learning-options-saved')).toBeVisible()
    await expect(batchField(page)).toHaveValue(suggested)
    await expect(page.getByTestId('placement-test-filled-in')).toHaveCount(0)
    await page.reload()
    await expect(batchField(page)).toHaveValue(suggested)
    await expect(page.getByTestId('learning-option-comprehensibleInput')).toBeChecked()
  })
}

test('the whole test works by keyboard, and Escape leaves the form as it was', async ({ page }) => {
  await page.goto('/en/settings')
  const open = page.getByRole('button', { name: enMessages.PlacementTest.open })
  const heading = page.getByTestId('placement-test').getByRole('heading', { level: 3 })

  await open.focus()
  await page.keyboard.press('Enter')
  await expect(heading).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('placement-test')).toBeHidden()
  await expect(open).toBeFocused()
  await expect(batchField(page)).toHaveValue('1')

  await page.keyboard.press('Enter')
  await takeTest(page, 'en', lastBatch, async (index) => {
    await expect(heading).toBeFocused()
    for (let tab = 0; tab <= index; tab++) await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
  })
  await expect(heading).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')

  await expect(batchField(page)).toHaveValue(String(lastBatch))
  await expect(batchField(page)).toBeFocused()
})

test('stopping before any answer suggests batch 1', async ({ page }) => {
  await page.goto('/en/settings')
  await page.getByRole('button', { name: enMessages.PlacementTest.open }).click()
  await page.getByTestId('placement-test-stop').click()

  await expect(page.getByTestId('placement-test-suggestion')).toHaveText('We suggest batch 1')
  await expect(page.getByTestId('placement-test-words-before')).toContainText('No words come before it')
})
