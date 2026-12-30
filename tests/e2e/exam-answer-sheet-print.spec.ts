import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'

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

const sizes = [['phone', { height: 740, width: 360 }], ['computer', { height: 1080, width: 1920 }]] as const

for (const [size, viewport] of sizes) {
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

/** A sheet of a book with these areas, ticked and begun on the start page. */
async function beginBook(page: Page, ...areas: string[]) {
  await page.goto('/en/exams/dtz-b1/practise/sheets')
  await main(page).getByLabel('Link or name of the book').fill('Musterbuch')
  await main(page).getByLabel('Name of the test').fill(`Print ${Date.now()}`)
  for (const area of areas) await main(page).getByRole('checkbox', { name: `All of ${area}` }).check()
  await main(page).getByRole('button', { name: 'Start' }).click()
  await expect(page).toHaveURL(/\/practise\/sheets\/\d+$/)
  return main(page).getByRole('region', { name: 'Antwortbogen' })
}

/** The sheet as it goes to paper, laid out as wide as an A4 page holds between its margins. */
async function asPaper(page: Page) {
  // Told once the page is ready: before that nobody listens.
  await expect(async () => {
    await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
    await expect(printed(page)).toHaveCount(1, { timeout: 500 })
  }).toPass()
  await page.setViewportSize({ height: 1000, width: 726 })
  await page.emulateMedia({ media: 'print' })
}

test('a finished sheet shows on paper which answers were wrong, without colour', async ({ browser, page }) => {
  test.setTimeout(150_000)
  await signedIn(browser, page)
  const paper = await beginBook(page, 'Hören')
  const box = (number: number, letter: string) => paper.locator(`[data-box="${number}-${letter}"]`)
  // 1 wrong with its right letter known, 5 wrong without one, 2 left empty, 3 right.
  for (const [number, letter] of [[1, 'a'], [3, 'a'], [5, 'c']] as const) await box(number, letter).click()
  await main(page).getByRole('button', { name: 'Hand in and check' }).click()
  await main(page).getByRole('button', { name: 'Yes, hand in' }).click()
  await expect(main(page).getByRole('button', { name: 'Show my score' })).toBeVisible()
  await box(1, 'a').click()
  await box(1, 'c').click()
  await box(5, 'c').click()
  await main(page).getByRole('button', { name: 'Show my score' }).click()
  await expect(main(page).getByRole('button', { name: 'Correct the check' })).toBeVisible()

  const signs = (area: Locator, number: number) => area.locator('.as-row', { has: page.locator(`[data-box^="${number}-"]`) }).locator('[data-sign="wrong"]')
  // On the screen the row's colour and its name say it, as before.
  for (const number of [1, 2, 5]) await expect(signs(paper, number).filter({ visible: true })).toHaveCount(0)

  await page.pdf({ path: 'test-results/print-finished.pdf', preferCSSPageSize: true })
  await page.emulateMedia({ media: 'print' })
  for (const number of [1, 2, 5]) await expect(signs(printed(page), number)).toBeVisible()
  await expect(signs(printed(page), 3).filter({ visible: true })).toHaveCount(0)
})

test('the line about correcting does not leave its box alone on a line', async ({ browser, page }) => {
  await signedIn(browser, page)
  await beginBook(page, 'Hören')
  await asPaper(page)
  const apart = await printed(page)
    .locator('.as-how')
    .first()
    .evaluate((how) => {
      const words = [...how.querySelectorAll('*'), how].flatMap((each) => [...each.childNodes]).find((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.includes('und kreuzen'))!
      const range = document.createRange()
      const at = words.textContent!.indexOf('und kreuzen')
      range.setStart(words, at)
      range.setEnd(words, at + 3)
      const text = range.getBoundingClientRect()
      // The last drawing of the box is the crossed one at the end of the line about correcting.
      const boxes = how.querySelectorAll('svg')
      const last = boxes[boxes.length - 1].getBoundingClientRect()
      return Math.abs(text.top + text.height / 2 - (last.top + last.height / 2))
    })
  expect(apart).toBeLessThan(10)
})

test('a sheet of Lesen alone with the longest names is still one page', async ({ browser, page }) => {
  await signedIn(browser, page)
  await page.goto('/en/exams/dtz-b1/practise/sheets')
  // As long as each field takes, in the widest letter.
  await main(page).getByLabel('Name', { exact: true }).fill('W'.repeat(60))
  await main(page).getByLabel('First name').fill('W'.repeat(60))
  await main(page).getByLabel('Test centre').fill('W'.repeat(100))
  await main(page).getByLabel('Town', { exact: true }).fill('W'.repeat(100))
  const paper = await beginBook(page, 'Lesen')
  await paper.getByRole('button', { name: 'Unterschreiben' }).click()
  expect(await printOut(page, 'test-results/print-lesen-long.pdf')).toEqual({ a4: true, pages: 1 })
})

/** Schreiben on paper (#260): an invented task and invented sentences. The long one ends in a line to look for. */
const task = { points: ['Warum Sie schreiben', 'Seit wann es kalt ist', 'Was Sie vorschlagen', 'Wann Sie Zeit haben'], situation: 'Die Heizung in Ihrer Probewohnung ist kaputt.' }
const shortLetter = 'Sehr geehrte Frau Lorenz,\n\nleider ist meine Heizung seit Montag kaputt. In der Wohnung ist es sehr kalt. Bitte schicken Sie bald jemanden. Ich habe am Freitag Zeit.\n\nMit freundlichen Grüßen\nMaria Mustermann'
/** Nearly as long as a letter may be (4,000 characters), and more than one page of lines. */
const longLetter = `${Array.from({ length: 52 }, (_, at) => `Satz ${at + 1}: In der Wohnung ist es kalt, und ich warte auf den Handwerker.`).join('\n')}\nMit freundlichen Grüßen am Ende`

/** Nothing around the lines of the letter may cut it off or keep it on one page. */
const holdsBack = (page: Page) =>
  printed(page).locator('.as-written').evaluate((lines) => {
    const found: string[] = []
    for (let each: Element | null = lines; each && each !== document.body; each = each.parentElement) {
      const style = getComputedStyle(each)
      if (style.overflow !== 'visible' || style.breakInside === 'avoid' || style.display === 'grid' || style.display === 'flex') found.push(`${each.className}: ${style.display} ${style.overflow} ${style.breakInside}`)
    }
    return found
  })

for (const [size, viewport] of sizes) {
  test.describe(`Schreiben on a ${size}`, () => {
    test.use({ hasTouch: size === 'phone', viewport })

    test('Schreiben is printed on a page of lines: empty, written and long', async ({ browser, page }) => {
      test.setTimeout(150_000)
      await signedIn(browser, page)
      await page.addInitScript(() => {
        window.print = () => {}
      })
      await page.goto('/en/exams/dtz-b1/practise/sheets')
      await main(page).getByLabel('Name', { exact: true }).fill('Mustermann')
      await main(page).getByLabel('First name').fill('Maria')
      await main(page).getByRole('checkbox', { name: 'Write the letter on the sheet' }).check()
      await main(page).getByRole('button', { name: 'Print an empty sheet' }).click()
      await expect(printed(page).locator('.as-written')).toHaveCount(1)
      expect(await printOut(page, `test-results/print-letter-empty-${size}.pdf`)).toEqual({ a4: true, pages: 1 })

      await main(page).getByLabel('Link or name of the book').fill('Musterbuch')
      await main(page).getByLabel('Name of the test').fill(`Print ${Date.now()}`)
      for (const area of ['Hören', 'Lesen']) await main(page).getByRole('checkbox', { name: `All of ${area}` }).check()
      await main(page).getByLabel('Situation, task A').fill(task.situation)
      for (const [index, point] of task.points.entries()) await main(page).getByLabel(`Point ${index + 1}, task A`).fill(point)
      await main(page).getByRole('button', { exact: true, name: 'Start' }).click()
      await expect(page).toHaveURL(/\/practise\/sheets\/\d+$/)
      await main(page).getByRole('button', { exact: true, name: '3 Schreiben' }).click()
      const lines = main(page).getByRole('textbox', { name: 'Brief' })
      await lines.fill(shortLetter)
      expect(await printOut(page, `test-results/print-letter-filled-${size}.pdf`)).toEqual({ a4: true, pages: 3 })
      await expect(printed(page).locator('.as-written')).toHaveText(shortLetter, { useInnerText: false })
      expect(await onPaperBesideTheSheet(page)).toEqual([])

      await lines.fill(longLetter)
      await expect(lines).toHaveValue(longLetter)
      const long = await printOut(page, `test-results/print-letter-long-${size}.pdf`)
      expect(long.a4).toBe(true)
      expect(long.pages).toBeGreaterThan(3)
      // All of it is there, to the last line, and nothing holds it back.
      await expect(printed(page).locator('.as-written')).toHaveText(longLetter, { useInnerText: false })
      await page.emulateMedia({ media: 'print' })
      expect(await holdsBack(page)).toEqual([])
    })
  })
}
