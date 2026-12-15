import { expect, test, type Page } from '@playwright/test'

// The seed fixture carries all of Wörter's outside sources, and the credits of
// its topics' explanations and exercises.

const sources = (page: Page) => page.getByTestId('sources').getByRole('listitem')

test('the footer leads to the sources page, which credits every outside source', async ({ page }) => {
  await page.goto('/en')
  await page.getByTestId('site-footer').getByRole('link', { name: 'Sources and licenses' }).click()

  await expect(page).toHaveURL('/en/sources')
  await expect(page).toHaveTitle('Sources and licenses | Vashabid')
  await expect(page.getByRole('heading', { level: 1, name: 'Sources and licenses' })).toBeVisible()
  await expect(page.getByText(/The content was adapted/)).toBeVisible()
  await expect(sources(page)).toHaveCount(28)

  const tatoeba = sources(page).filter({ has: page.getByRole('heading', { name: /^Tatoeba \(opens/ }) })
  await expect(tatoeba.getByRole('link', { name: /^Tatoeba/ })).toHaveAttribute('href', 'https://tatoeba.org/')
  await expect(tatoeba).toContainText('Example sentences and reading sentences')
  await expect(tatoeba.getByRole('link', { name: /^CC BY 2.0 FR/ })).toHaveAttribute(
    'href',
    'https://creativecommons.org/licenses/by/2.0/fr/',
  )
  await expect(tatoeba).toContainText('Tatoeba contributors')

  // Every source has a link; Wörter's own texts are not listed.
  for (const source of await sources(page).all()) {
    await expect(source.getByRole('heading').getByRole('link')).toHaveAttribute('href', /^https:\/\//)
  }
  await expect(page.getByTestId('sources')).not.toContainText(/Own (text|list)/)
})

test('the sources page in Bangla, from the footer, on a phone', async ({ page }) => {
  await page.setViewportSize({ height: 844, width: 390 })
  await page.goto('/bn')
  await page.getByTestId('site-footer').getByRole('link', { name: 'উৎস ও লাইসেন্স' }).click()

  await expect(page).toHaveURL('/bn/sources')
  await expect(page.getByRole('heading', { level: 1, name: 'উৎস ও লাইসেন্স' })).toBeVisible()
  await expect(sources(page)).toHaveCount(28)
  await expect(sources(page).first()).toContainText('চলচ্চিত্র ও টিভির সাবটাইটেলে কোন শব্দ কত বার আসে')
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth),
  ).toBe(false)
})

test('a grammar explanation is credited under its text, one of our own is not', async ({ page }) => {
  await page.goto('/en/grammar/accusative')
  const credit = page.getByTestId('explanation-credit')
  await expect(credit).toHaveCount(1)
  await expect(credit.getByRole('link', { name: /^Der Akkusativ – The accusative case/ })).toHaveAttribute(
    'href',
    'https://boisestate.pressbooks.pub/grammardeutschimblickgerm101/chapter/83/',
  )
  await expect(credit.getByRole('link', { name: /^CC BY 4.0/ })).toHaveAttribute(
    'href',
    'https://creativecommons.org/licenses/by/4.0/',
  )

  await page.goto('/en/grammar/es-gibt-man')
  await expect(page.getByRole('region', { name: 'Exercises' })).toBeVisible()
  await expect(page.getByTestId('explanation-credit')).toHaveCount(0)
})

test("a credited exercise names its author and license, and links the sentence it was made from once it's answered", async ({
  page,
}) => {
  await page.goto('/en/grammar/noun-plural')
  const player = page.getByRole('region', { name: 'Exercises' })
  const credit = player.getByTestId('exercise-credit')
  const sourcePage = credit.getByRole('link', { name: /^Source page/ })

  await expect(player.getByText('Es bleiben nur noch zwei')).toBeVisible()
  await expect(credit).toContainText('Author: Tatoeba contributors; gap-fill made by Wörter')
  await expect(credit.getByRole('link', { name: /^CC BY 2.0 FR/ })).toBeVisible()
  // The sentence's page shows the answer.
  await expect(sourcePage).toHaveCount(0)

  await player.getByRole('textbox', { name: 'Blank 1' }).fill('Tage')
  await player.getByRole('button', { name: 'Check' }).click()
  await expect(sourcePage).toHaveAttribute('href', 'https://tatoeba.org/sentences/show/967155')
})
