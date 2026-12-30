import { expect, test, type Browser, type Page } from '@playwright/test'

/** The answer sheet on paper (#261): A4, a page for each page of the sheet, and nothing of the site around it. */
const password = 'a-long-enough-password'

async function signedIn(browser: Browser, page: Page) {
  const email = `print-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  const context = await browser.newContext()
  try {
    const admin = await context.request.post('/api/users/login', { data: { email: 'admin@vashabid.local', password: 'change-me-in-development' } })
    expect(admin.ok()).toBe(true)
    const created = await context.request.post('/api/users', {
      data: { accountStatus: 'active', displayName: 'Print learner', email, exams: ['dtz-b1'], features: [], startPage: 'dtz-b1', password, role: 'learner', supportMode: 'en', uiLocale: 'en' },
    })
    expect(created.status()).toBe(201)
  } finally {
    await context.close()
  }
  expect((await page.request.post('/api/users/login', { data: { email, password } })).ok()).toBe(true)
}

const main = (page: Page) => page.getByRole('main')
const printed = (page: Page) => page.locator('body > .as-print-only')

/** The page as Chromium prints it: how many sheets of paper, and whether each is A4 upright. */
async function printOut(page: Page, path?: string): Promise<{ a4: boolean; pages: number }> {
  const pdf = (await page.pdf({ path, preferCSSPageSize: true })).toString('latin1')
  const boxes = [...pdf.matchAll(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/g)].map(([, width, height]) => [Math.round(Number(width)), Math.round(Number(height))])
  return {
    a4: boxes.length > 0 && boxes.every(([width, height]) => Math.abs(width - 595) <= 1 && Math.abs(height - 842) <= 1),
    pages: (pdf.match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length,
  }
}

/** What of the site can be seen in print beside the sheet's copy. */
async function onPaperBesideTheSheet(page: Page) {
  await page.emulateMedia({ media: 'print' })
  const seen = await page.evaluate(() =>
    [...document.body.children].filter((child) => !child.matches('.as-print-only') && getComputedStyle(child).display !== 'none' && (child as HTMLElement).offsetHeight > 0).map((child) => child.tagName),
  )
  // Back to the browser's own: `screen` here would have the PDF made as the screen looks.
  await page.emulateMedia({ media: null })
  return seen
}

for (const [size, viewport] of [['phone', { height: 740, width: 360 }], ['computer', { height: 1080, width: 1920 }]] as const) {
  test.describe(`on a ${size}`, () => {
    test.use({ hasTouch: size === 'phone', viewport })

    test('an empty sheet and a filled one are printed on A4, one page for each page of the sheet', async ({ browser, page }) => {
      test.setTimeout(150_000)
      await signedIn(browser, page)
      await page.addInitScript(() => {
        window.print = () => {}
      })
      await page.goto('/en/exams/dtz-b1/practise/sheets')
      await main(page).getByLabel('Name', { exact: true }).fill('Mustermann')
      await main(page).getByLabel('First name').fill('Maria')
      await main(page).getByRole('button', { name: 'Print an empty sheet' }).click()
      await expect(printed(page).getByRole('radiogroup', { includeHidden: true })).toHaveCount(45)
      expect(await onPaperBesideTheSheet(page)).toEqual([])
      expect(await printOut(page, `test-results/print-empty-${size}.pdf`)).toEqual({ a4: true, pages: 2 })

      await main(page).getByLabel('Link or name of the book').fill('Musterbuch')
      await main(page).getByLabel('Name of the test').fill(`Print ${Date.now()}`)
      for (const area of ['Hören', 'Lesen']) await main(page).getByRole('checkbox', { name: `All of ${area}` }).check()
      await main(page).getByRole('button', { name: 'Start' }).click()
      await expect(page).toHaveURL(/\/practise\/sheets\/\d+$/)
      const paper = main(page).getByRole('region', { name: 'Antwortbogen' })
      await paper.locator('[data-box="1-a"]').click()
      await paper.locator('[data-box="1-b"]').click()
      await paper.locator('[data-box="5-c"]').click()
      await paper.getByRole('button', { name: 'Unterschreiben' }).click()

      // As the browser's own print does it: the page is told, not asked by a button of ours.
      expect(await printOut(page, `test-results/print-filled-${size}.pdf`)).toEqual({ a4: true, pages: 2 })
      expect(await onPaperBesideTheSheet(page)).toEqual([])
      await expect(printed(page).locator('[data-box="1-a"]')).toHaveAttribute('aria-label', 'a, ausgefüllt')
      await expect(printed(page).getByText('Geburtsdatum:')).toHaveCount(1)
    })
  })
}

test('a sheet of Hören alone is one page', async ({ browser, page }) => {
  await signedIn(browser, page)
  await page.goto('/en/exams/dtz-b1/practise/sheets')
  await main(page).getByLabel('Link or name of the book').fill('Musterbuch')
  await main(page).getByLabel('Name of the test').fill(`Print ${Date.now()}`)
  await main(page).getByRole('checkbox', { name: 'All of Hören' }).check()
  await main(page).getByRole('button', { name: 'Start' }).click()
  await expect(main(page).getByRole('region', { name: 'Antwortbogen' })).toBeVisible()
  expect(await printOut(page)).toEqual({ a4: true, pages: 1 })
})
