import { expect, test } from '@playwright/test'

// The seed fixture holds the 864 phrases whose words it all holds (die Angst,
// #25, completes jemandem Angst einjagen, on page 3; schön, #33, ganz schön and
// six more) and es tut mir leid (865), and leid (word 145) with its main phrase
// (#26).

test("the phrase list shows Wörter's phrases, most frequent first, 50 a page", async ({ page }) => {
  await page.goto('/en')
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Phrases' }).click()

  await expect(page).toHaveURL(/\/en\/phrases$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Phrases' })).toBeVisible()
  await expect(page.getByText('865 phrases, most frequent first')).toBeVisible()
  const phrases = page.getByTestId('phrase-list').getByRole('listitem')
  await expect(phrases).toHaveCount(50)
  await expect(phrases.nth(0).locator('a[lang="de"]')).toHaveText('es gibt')
  await expect(phrases.nth(1).locator('a[lang="de"]')).toHaveText('noch nicht')
  await expect(phrases.nth(2).locator('a[lang="de"]')).toHaveText('zu haben')
  await expect(phrases.nth(0)).toContainText('there is, there are')
  await expect(phrases.nth(0)).toContainText('Idiom')

  await page.getByRole('navigation', { name: 'Phrase pages' }).getByRole('link', { name: /Next/ }).click()
  await expect(page).toHaveURL(/\/en\/phrases\?page=2$/)
  // ganz schön (#33) is among the first 50, so page 2 starts with zu sich kommen.
  await expect(page.getByTestId('phrase-list').getByRole('listitem').first().locator('a[lang="de"]')).toHaveText(
    'zu sich kommen',
  )
})

test('a phrase page links to its words, and those word pages link back', async ({ page }) => {
  await page.goto('/en/phrases/es-tut-mir-leid')

  await expect(page.getByRole('heading', { level: 1, name: 'es tut mir leid' })).toHaveAttribute('lang', 'de')
  await expect(page.getByText('Es tut mir leid.', { exact: true })).toHaveAttribute('lang', 'de')
  await expect(page.getByText("I'm sorry.", { exact: true })).toBeVisible()
  const words = page.getByRole('list', { name: 'Words in this phrase' })
  // leidtun is not in the fixture.
  await expect(words.getByRole('link')).toHaveCount(3)

  await words.getByRole('link', { name: 'mir' }).click()
  await expect(page).toHaveURL(/\/en\/words\/mir$/)
  const mirPhrases = page.getByRole('region', { name: 'Phrases with mir' })
  await mirPhrases.getByRole('link', { name: 'es tut mir leid' }).click()
  await expect(page).toHaveURL(/\/en\/phrases\/es-tut-mir-leid$/)
})

test('leid shows es tut mir leid as its main phrase, linked to the phrase page', async ({ page }) => {
  await page.goto('/en/words/leid')

  // The main phrase is the headline; the word stays on the page and in its title.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('es tut mir leid')
  await expect(page).toHaveTitle('leid — German word | Vashabid')
  const mainPhrase = page.getByTestId('word-main-phrase')
  await expect(mainPhrase).toContainText("I'm sorry")
  await expect(page.getByTestId('word-main-phrase-headword')).toHaveText('leid — mostly learnt in this phrase')
  await expect(page.getByRole('region', { name: 'Phrases with leid' }).getByRole('listitem')).toHaveCount(2)

  await mainPhrase.getByRole('link', { name: 'es tut mir leid' }).click()
  await expect(page).toHaveURL(/\/en\/phrases\/es-tut-mir-leid$/)
  await page.getByRole('list', { name: 'Words in this phrase' }).getByRole('link', { name: 'leid' }).click()
  await expect(page).toHaveURL(/\/en\/words\/leid$/)
})

test("a word with many phrases shows the first ten and links to the phrase list filtered by it", async ({ page }) => {
  await page.goto('/en/words/der-die-das')

  const section = page.getByRole('region', { name: 'Phrases with der / die / das' })
  await expect(section.getByRole('listitem')).toHaveCount(10)
  await section.getByRole('link', { name: 'All 171 phrases with der / die / das' }).click()

  await expect(page).toHaveURL(/\/en\/phrases\?word=der-die-das$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Phrases with der / die / das' })).toBeVisible()
  await expect(page.getByText('171 phrases, most frequent first')).toBeVisible()
  await page.getByRole('navigation', { name: 'Phrase pages' }).getByRole('link', { name: /Next/ }).click()
  await expect(page).toHaveURL(/\/en\/phrases\?word=der-die-das&page=2$/)
})

test('a word without phrases has no phrase section; an unknown phrase has no page', async ({ page }) => {
  await page.goto('/en/words/das-okay')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Okay')
  await expect(page.getByTestId('word-phrases')).toHaveCount(0)
  await expect(page.getByTestId('word-main-phrase')).toHaveCount(0)

  await page.goto('/en/phrases/es-tut-mir-nicht-leid')
  await expect(page.getByText('Page not found')).toBeVisible()
})

test('the phrase pages in the Bangla UI keep the German German', async ({ page }) => {
  await page.goto('/bn/phrases')
  await expect(page.getByRole('heading', { level: 1, name: 'বাগধারা ও বাক্যাংশ' })).toBeVisible()

  await page.goto('/bn/words/leid')
  await expect(page.locator('h1[lang="de"]')).toHaveText('es tut mir leid')
  await expect(page.getByTestId('word-main-phrase-headword')).toContainText('সাধারণত এই বাক্যাংশে শেখা হয়')
})
