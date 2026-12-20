import { expect, test } from '@playwright/test'

import { accessibleEverywhere, accounts, asAdmin, look, overflow, shift, signedIn, themes } from './support/player'

/** The study section for Schreiben (#195) on a narrow phone: list, strategy page and a study letter, with its aids. */
const base = () => process.env.PLAYWRIGHT_TEST_BASE_URL ?? `http://localhost:${process.env.PORT ?? 3103}`
const study = '/en/exam/practise/writing/study'
const phone = { height: 740, width: 360 }

test.beforeAll(async ({ browser }) => {
  await asAdmin(browser, base, async (request) => {
    const found = await request.get('/api/exam-phrases?depth=0&limit=1&where[german][equals]=Könnten Sie mir bitte …')
    if ((await found.json()).docs.length > 0) return
    const created = await request.post('/api/exam-phrases', {
      data: { _status: 'published', english: 'Could you please …', example: 'Könnten Sie mir bitte die Adresse sagen?', german: 'Könnten Sie mir bitte …', purpose: 'ask-information', register: 'formal' },
    })
    expect(created.status(), await created.text()).toBe(201)
  })
})

test.afterAll(async ({ browser }) => {
  await asAdmin(browser, base, async (request) => {
    for (const id of accounts) await request.delete(`/api/users/${id}`)
  })
})

test('a learner opens the study section from Practise, reads a letter and marks it studied', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { viewport: phone })
  await page.goto('/en/exam/practise')
  const entry = page.getByRole('link', { name: /Study letters/ })
  await expect(entry).toContainText('0 of 3 studied')
  await entry.click()

  await expect(page.getByRole('heading', { level: 1, name: 'Study letters' })).toBeVisible()
  await page.getByRole('link', { name: /How the writing part works/ }).click()
  await expect(page.getByRole('heading', { name: 'How the writing part works', level: 1 })).toBeVisible()
  await expect(page.getByText('Greet, then say why you write.')).toBeVisible()
  await page.goBack()

  await page.getByRole('link', { name: /Die Heizung ist kaputt/ }).click()
  await expect(page.getByRole('heading', { level: 3, name: /Point 2/ })).toBeVisible()
  expect(await overflow(page)).toBe(0)

  // Highlight, in both views.
  await page.getByRole('button', { name: 'Highlight point 2' }).first().click()
  await expect(page.locator('.study-letter')).toHaveAttribute('data-highlight', '2')

  // The full letter: kept on the device, and there on reload without the page moving.
  await page.getByRole('radio', { name: 'Full letter' }).check()
  await expect(page.getByRole('heading', { level: 3, name: /Point 2/ })).toBeHidden()
  await expect(page.locator('.study-letter')).toHaveAttribute('data-highlight', '2')
  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.locator('html')).toHaveAttribute('data-study-view', 'full')
  await expect(page.getByRole('radio', { name: 'Full letter' })).toBeChecked()
  expect(await shift(page)).toBeLessThan(0.02)
  expect(await overflow(page)).toBe(0)
  await page.getByRole('radio', { name: 'Point by point' }).check()
  await expect(page.getByRole('heading', { level: 3, name: /Point 2/ })).toBeVisible()

  // Translations.
  await expect(page.getByText('That is why it is very cold in the flat.')).toHaveCount(0)
  await page.getByRole('switch', { name: 'English' }).click()
  await expect(page.getByText('That is why it is very cold in the flat.')).toBeVisible()
  await page.getByRole('switch', { name: 'Bangla' }).click()
  await expect(page.getByText('তাই ফ্ল্যাটে খুব ঠান্ডা।')).toBeVisible()
  await expect(page.getByText('AI translation').first()).toBeVisible()

  // A phrase, and its card.
  await page.getByRole('button', { name: 'Könnten Sie mir bitte', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Könnten Sie mir bitte …' })
  await expect(sheet.getByText('Ask for information')).toBeVisible()
  await sheet.getByRole('button', { name: 'Practise this phrase' }).click()
  await expect(sheet.getByText("Done. This phrase is in today's review.")).toBeVisible()
  await sheet.getByRole('button', { name: 'Close' }).first().click()

  // Studied, and next.
  await page.getByRole('button', { name: 'Mark as studied' }).click()
  await expect(page.getByRole('button', { name: 'Studied. Tap to undo.' })).toBeVisible()
  await page.getByRole('link', { name: /Next/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Ein Kurs an der Volkshochschule' })).toBeVisible()
  await expect(page.getByText('2 / 3')).toBeVisible()

  await page.goto(study)
  await expect(page.getByRole('link', { name: /Die Heizung ist kaputt/ })).toContainText('Studied')
  await page.goto('/en/exam/practise')
  await expect(page.getByRole('link', { name: /Study letters/ })).toContainText('1 of 3 studied')
  await page.context().close()
})

test('the Bangla interface shows the Bangla texts, the Bangla switch first', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { viewport: phone })
  await page.goto('/bn/exam/practise/writing/study/heizung')
  await expect(page.getByRole('heading', { level: 3, name: /পয়েন্ট 1/ })).toBeVisible()
  await expect(page.getByRole('switch').first()).toHaveAccessibleName('বাংলা')
  await expect(page.getByText('পূর্ণ বাক্যে সময় বলা হয়েছে।')).toBeVisible()
  expect(await overflow(page)).toBe(0)
  await page.context().close()
})

test('a letter has no violation and nothing wider than the screen in any theme and mode, in both views', async ({ browser }) => {
  test.slow()
  const page = await signedIn(browser, base, 'learner', { viewport: phone })
  await page.goto(`${study}/heizung`)
  await page.getByRole('switch', { name: 'English' }).click()
  await page.getByRole('switch', { name: 'Bangla' }).click()
  for (const view of ['Point by point', 'Full letter']) {
    await page.getByRole('radio', { name: view }).check()
    for (const theme of themes) {
      for (const mode of ['light', 'dark']) {
        await look(page, theme, mode)
        expect(await overflow(page), `${view} ${theme} ${mode}`).toBe(0)
      }
    }
    await look(page, 'coded', 'light')
    await accessibleEverywhere(page)
  }
  await page.context().close()
})

test('the list and the strategy page have no violation', async ({ browser }) => {
  test.slow()
  const page = await signedIn(browser, base, 'learner', { viewport: phone })
  for (const address of [study, `${study}/how`]) {
    await page.goto(address)
    await accessibleEverywhere(page)
  }
  await page.context().close()
})

test('an account without the exam feature finds no page', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { features: [], viewport: phone })
  for (const address of [study, `${study}/how`, `${study}/heizung`]) expect((await page.goto(address))?.status(), address).toBe(404)
  await page.context().close()
})
