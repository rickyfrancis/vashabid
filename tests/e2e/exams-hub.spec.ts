import { expect, test } from '@playwright/test'

import { accounts, asAdmin, axe, look, overflow, signedIn, themes } from './support/player'

/** The exams hub and the addresses of before (#215), in the browser. */
const base = () => test.info().project.use.baseURL!

test.afterAll(async ({ browser }) => {
  await asAdmin(browser, base, async (request) => {
    for (const id of accounts) await request.delete(`/api/users/${id}`)
  })
})

test('the hub lists the exams of the account, and the header leads there where there is more than one', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { features: ['dtz-b1', 'lid'] })

  await page.goto('/en/words')
  await page.getByTestId('site-header').getByRole('link', { name: 'Exam practice' }).click()
  await expect(page).toHaveURL(/\/en\/exams$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Your exams' })).toBeVisible()
  const main = page.getByRole('main')
  await expect(main.getByRole('link', { name: 'DTZ B1 No date yet' })).toHaveAttribute('href', '/en/exams/dtz-b1')
  await main.getByRole('link', { name: 'Leben in Deutschland No date yet' }).click()
  await expect(page).toHaveURL(/\/en\/exams\/lid$/)
  await page.context().close()
})

test('with one exam the header leads straight to it, and the hub is still there', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { features: ['lid'] })

  await page.goto('/en/words')
  await expect(page.getByTestId('site-header').getByRole('link', { name: 'Exam practice' })).toHaveAttribute('href', '/en/exams/lid')
  expect((await page.goto('/en/exams'))?.status()).toBe(200)
  await expect(page.getByRole('main').getByRole('link')).toHaveCount(1)
  await page.context().close()
})

/** Bookmarks, links in emails already sent and the installed app's kept pages name these. */
test('every old address moves on for good, with its query', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { features: ['dtz-b1', 'lid'] })

  for (const [from, to] of [
    ['/en/exam', '/en/exams/dtz-b1'],
    ['/bn/exam/words?x=1', '/bn/exams/dtz-b1/words?x=1'],
    ['/en/exam/lid/cards', '/en/exams/lid/cards'],
    ['/en/exam/practise/writing/study/how', '/en/exams/dtz-b1/practise/learning/writing/how'],
  ]) {
    const answer = await page.request.get(from, { maxRedirects: 0 })
    expect([answer.status(), answer.headers().location], from).toEqual([308, to])
  }
  await page.goto('/en/exam')
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1$/)
  await page.context().close()
})

// An admin is shown the new design, where the themes are.
for (const role of ['admin', 'learner'] as const) {
  test(`the hub fits and has no violation at 360 px in four themes, light and dark (${role})`, async ({ browser }) => {
    test.setTimeout(120_000)
    const page = await signedIn(browser, base, role, { features: ['dtz-b1', 'lid'], viewport: { height: 780, width: 360 } })

    for (const locale of ['en', 'bn']) {
      await page.goto(`/${locale}/exams`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      for (const theme of themes) {
        for (const mode of ['light', 'dark']) {
          await page.emulateMedia({ colorScheme: mode as 'dark' | 'light', reducedMotion: 'reduce' })
          await look(page, theme, mode)
          expect(await axe(page), `${locale} ${theme}/${mode}`).toEqual([])
          expect(await overflow(page), `${locale} ${theme}/${mode}`).toBe(0)
        }
      }
      for (const row of await page.getByRole('main').getByRole('link').all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    }
    await page.context().close()
  })
}
