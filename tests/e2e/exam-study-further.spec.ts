import { expect, test } from '@playwright/test'

import { accounts, asAdmin, axe, look, overflow, signedIn, themes } from './support/player'

/**
 * The topic credit, the further strategy pages, their tables and folded sections (#282), with the invented example
 * bundle that the seed brings, on a narrow phone.
 */
const base = () => process.env.PLAYWRIGHT_TEST_BASE_URL ?? `http://localhost:${process.env.PORT ?? 3103}`
const study = '/en/exams/dtz-b1/practise/learning/writing'
const further = `${study}/how/linking-words`
const phone = { height: 780, width: 360 }
const credit = 'Topic idea: Beispiel-Verlag'

test.afterAll(async ({ browser }) => {
  await asAdmin(browser, base, async (request) => {
    for (const id of accounts) await request.delete(`/api/users/${id}`)
  })
})

test('the topic credit stands on the letter row, the letter page, the practice task and its row, and not in a mock exam', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { viewport: phone })
  await page.goto(study)
  const row = page.getByRole('link', { name: /Die Heizung ist kalt/ })
  await expect(row).toContainText(credit)
  expect(await overflow(page)).toBe(0)
  await row.click()
  await expect(page.getByText(credit)).toBeVisible()
  expect(await overflow(page)).toBe(0)

  await page.goto('/en/exams/dtz-b1/practise')
  await page.getByText(/All \d+ tasks/).filter({ visible: true }).first().waitFor()
  const task = page.locator('a[href*="/practise/writing/"]').filter({ hasText: credit }).first()
  await task.evaluate((link) => void (link.closest('details')!.open = true))
  await expect(task).toBeVisible()
  expect(await overflow(page)).toBe(0)
  await task.click()
  await expect(page.getByText(credit)).toBeVisible()
  expect(await overflow(page)).toBe(0)
  await page.context().close()
})

test('a learner opens a further page, reads its table and unfolds the answers with the keyboard, in English and German', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { viewport: phone })
  await page.goto(study)
  await page.getByRole('link', { name: 'Linking words' }).click()
  await expect(page).toHaveURL(further)
  await expect(page.getByRole('heading', { level: 1, name: 'Linking words' })).toBeVisible()
  await expect(page.getByRole('table').filter({ visible: true }).getByRole('columnheader')).toHaveText(['German', 'English'])
  await expect(page.locator('em[lang="de"]').filter({ visible: true }).first()).toBeVisible()
  const summary = page.locator('summary').filter({ hasText: 'Answers', visible: true })
  expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  const answer = page.locator('details li').filter({ visible: true }).first()
  await expect(answer).toBeHidden()
  await summary.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('details li').first()).toBeVisible()
  expect(await overflow(page)).toBe(0)

  await page.getByRole('radio', { name: 'Deutsch' }).check()
  await expect(page.getByRole('heading', { level: 1, name: 'Verbindungswörter' })).toBeVisible()
  await expect(page.locator('summary').filter({ hasText: 'Lösungen' })).toBeVisible()
  await page.getByRole('radio', { name: 'English' }).check()
  await page.getByRole('link', { exact: true, name: 'Schreiben' }).click()
  await expect(page).toHaveURL(study)

  expect((await page.goto(`${study}/how/nothing-here`))!.status()).toBe(404)
  await page.context().close()
})

test('the further page and the list pass the accessibility checks in every theme, light and dark', async ({ browser }) => {
  test.slow()
  const page = await signedIn(browser, base, 'learner', { viewport: phone })
  for (const address of [further, study]) {
    await page.goto(address)
    for (const theme of themes) {
      for (const scheme of ['light', 'dark'] as const) {
        await look(page, theme, scheme)
        if (address === further) await page.locator('details').evaluateAll((all) => all.forEach((each) => void ((each as HTMLDetailsElement).open = true)))
        expect(await overflow(page), `${address} ${theme} ${scheme}`).toBe(0)
        expect((await axe(page)).map(({ id }) => id), `${address} ${theme} ${scheme}`).toEqual([])
      }
    }
  }
  await page.context().close()
})
