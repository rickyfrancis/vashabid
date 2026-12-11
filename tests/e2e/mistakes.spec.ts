import { expect, test } from '@playwright/test'

// The seed fixture holds the grammar mistakes of its 32 topics (noun plural: 18
// learner-relevant), schon and schön (word 120, an extra word) with their
// mistakes, all 11 learner errors (11 learner sentences labelled noun plural) and
// all 88 false friends, of which only also is a fixture word (#33).

test('a topic page shows its common mistakes and real learner errors', async ({ page }) => {
  await page.goto('/en/grammar/noun-plural')

  const mistakes = page.getByRole('region', { name: 'Common mistakes' })
  await expect(mistakes.getByRole('listitem')).toHaveCount(18)
  const first = mistakes.getByRole('listitem').first()
  await expect(first.getByTestId('mistake-wrong')).toHaveText('Es gibt viele verschiedene wrong: Grunde dafür.')
  // The wrong part is marked visibly, not by colour alone: a wavy underline.
  const marked = first.getByTestId('mistake-wrong').locator('mark')
  await expect(marked).toHaveCSS('text-decoration-style', 'wavy')
  await expect(first.getByTestId('mistake-correction')).toHaveText('Gründe')
  await expect(first).toContainText('Many masculine nouns add an umlaut in the plural')

  const errors = page.getByRole('region', { name: 'Real learner errors' })
  await expect(errors.getByRole('heading', { level: 3 })).toHaveText(['A2', 'B1', 'B2', 'C1'])
  await expect(errors.getByTestId('learner-sentence')).toHaveCount(11)
  const grussen = errors.getByRole('listitem').filter({ hasText: 'Mit freundlichen Grüßen Maria' })
  await expect(grussen.getByTestId('learner-sentence')).toHaveText('Mit freundlichen wrong: Grußen Maria.')
  await expect(grussen).toContainText("Forms that don't exist")
  await expect(grussen).toContainText('0.33 per 100 words at B1')
})

test('schön links to schon with the explanation, and schon back to schön', async ({ page }) => {
  await page.goto('/en/words/schoen')

  const confusables = page.getByRole('region', { name: 'Easily confused' })
  const withSchon = confusables.getByRole('heading', { level: 3, name: 'schön or schon?' })
  await expect(withSchon).toBeVisible()
  await expect(confusables).toContainText('Das ist ganz wrong: schon teuer.')
  await expect(confusables).toContainText('In the set phrase ganz schön (pretty, quite) the word is schön, with the umlaut')
  await expect(confusables.getByRole('heading', { level: 3, name: 'Other mistakes with schön' })).toBeVisible()

  await withSchon.getByRole('link', { name: 'schon' }).click()
  await expect(page).toHaveURL('/en/words/schon')
  const back = page.getByRole('region', { name: 'Easily confused' })
  await back.getByRole('heading', { level: 3, name: 'schon or schön?' }).getByRole('link', { name: 'schön' }).click()
  await expect(page).toHaveURL('/en/words/schoen')
})

test('the false friends page lists all 88, in German order, linked from the word list', async ({ page }) => {
  await page.goto('/en/words')
  await page.getByRole('link', { name: 'False friends: German words that look English' }).click()

  await expect(page).toHaveURL('/en/false-friends')
  await expect(page.getByRole('heading', { level: 1, name: 'False friends' })).toBeVisible()
  await expect(page.getByText('88 false friends')).toBeVisible()
  const items = page.getByTestId('false-friends').getByRole('listitem')
  await expect(items).toHaveCount(88)
  await expect(items.first().getByRole('heading', { level: 2 })).toHaveText('Advokat')
  await expect(items.last().getByRole('heading', { level: 2 })).toHaveText('Warenhaus')

  const also = items.filter({ has: page.getByRole('heading', { level: 2, name: 'also' }) })
  await expect(also).toContainText('thus; therefore; so')
  await expect(also).toContainText('For “also”, say')
  await expect(also.locator('[lang="de"]', { hasText: 'auch' })).toBeVisible()
  await also.getByRole('link', { name: 'also' }).click()
  await expect(page).toHaveURL('/en/words/also')
})

test('the Bangla UI', async ({ page }) => {
  await page.goto('/bn/false-friends')
  await expect(page.getByRole('heading', { level: 1, name: 'ভুয়া বন্ধু (False friends)' })).toBeVisible()
  await expect(page.getByTestId('false-friends').getByRole('listitem')).toHaveCount(88)

  await page.goto('/bn/grammar/noun-plural')
  await expect(page.getByRole('region', { name: 'সাধারণ ভুল' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'শিক্ষার্থীদের আসল ভুল' })).toBeVisible()

  await page.goto('/bn/words/schoen')
  await expect(page.getByRole('region', { name: 'সহজে গুলিয়ে যায়' })).toBeVisible()
})
