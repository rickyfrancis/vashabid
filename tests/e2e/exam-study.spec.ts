import { expect, test, type Page } from '@playwright/test'

import { accounts, asAdmin, commaStays, fine, look, shift, signedIn, themes, tokenColour } from './support/player'

/** The study section for Schreiben (#195) on a narrow phone: list, strategy page and a study letter, with its aids. */
const base = () => process.env.PLAYWRIGHT_TEST_BASE_URL ?? `http://localhost:${process.env.PORT ?? 3103}`
const learning = '/en/exams/dtz-b1/practise/learning'
/** Learning → Schreiben (#206). */
const study = `${learning}/writing`
/** The invented letter of the example bundle, which the seed brings (#193). */
const letter = `${study}/letters/beispiel-heizung`
const phone = { height: 740, width: 360 }

test.afterAll(async ({ browser }) => {
  await asAdmin(browser, base, async (request) => {
    for (const id of accounts) await request.delete(`/api/users/${id}`)
  })
})

const badges = (page: Page) => page.getByRole('button', { name: /^Highlight point/ })

test('a learner goes from Practise to Learning, reads a letter and marks it studied', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { viewport: phone })
  await page.goto('/en/exams/dtz-b1/practise')
  await expect(page.getByRole('link', { name: /Learning: Schreiben/ })).toContainText('0 of 1 studied')
  const sides = page.getByRole('navigation', { name: 'Practise or Learning' })
  await sides.getByRole('link', { name: 'Learning' }).click()
  await expect(page).toHaveURL(learning)
  await expect(page.getByRole('heading', { level: 1, name: 'Learning' })).toBeVisible()
  await expect(sides.getByRole('link', { name: 'Learning' })).toHaveAttribute('aria-current', 'page')
  await page.goBack()
  await expect(page.getByRole('heading', { level: 1, name: 'Practise' })).toBeVisible()
  await page.goForward()
  const part = page.getByRole('link', { name: /Schreiben/ }).filter({ hasText: 'Letters' })
  await expect(part).toContainText('Letters · 0 of 1 studied')
  await part.click()

  await expect(page.getByRole('heading', { level: 1, name: 'Schreiben' })).toBeVisible()
  await page.getByRole('link', { name: /How the writing part works/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'How the writing part works' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'What is asked' })).toBeVisible()
  // German where chosen, and kept on the device.
  await page.getByRole('radio', { name: 'Deutsch' }).check()
  await expect(page.getByRole('heading', { name: 'Was verlangt wird' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'What is asked' })).toBeHidden()
  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.getByRole('radio', { name: 'Deutsch' })).toBeChecked()
  await expect(page.getByRole('heading', { name: 'Was verlangt wird' })).toBeVisible()
  await page.getByRole('radio', { name: 'English' }).check()

  await page.getByRole('link', { exact: true, name: 'Schreiben' }).click()
  await page.getByRole('link', { name: /Die Heizung ist kalt/ }).click()
  await expect(page.getByRole('heading', { level: 3, name: /Point 2/ })).toBeVisible()
  await expect(page.getByText('1 / 1')).toBeVisible()

  await page.getByRole('button', { name: 'Highlight point 2' }).first().click()
  await expect(page.locator('.study-letter')).toHaveAttribute('data-highlight', '2')
  await page.getByRole('button', { name: 'Highlight point 2' }).first().click()
  await expect(page.locator('.study-letter')).not.toHaveAttribute('data-highlight')

  // The full letter keeps a badge at the start of each point's paragraph.
  await page.getByRole('radio', { name: 'Full letter' }).check()
  await expect(page.getByRole('heading', { level: 3, name: /Point 2/ })).toBeHidden()
  await expect(badges(page).filter({ visible: true })).toHaveCount(4)
  await badges(page).filter({ visible: true }).nth(2).click()
  await expect(page.locator('.study-letter')).toHaveAttribute('data-highlight', '3')
  await badges(page).filter({ visible: true }).nth(2).click()
  await expect(page.locator('.study-letter')).not.toHaveAttribute('data-highlight')

  // Kept on the device: there after a navigation inside the app, and on reload without the page moving.
  // Back to where the letters are, not to the top of Schreiben.
  await page.getByRole('link', { exact: true, name: 'Letters' }).click()
  await expect(page).toHaveURL(`${study}#letters`)
  await expect(page.getByRole('heading', { level: 2, name: 'Letters' })).toBeInViewport()
  await page.getByRole('link', { name: /Die Heizung ist kalt/ }).click()
  await expect(page.getByRole('radio', { name: 'Full letter' })).toBeChecked()
  await expect(page.getByRole('heading', { level: 3, name: /Point 2/ })).toBeHidden()
  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.getByRole('radio', { name: 'Full letter' })).toBeChecked()
  expect(await shift(page)).toBeLessThan(0.02)
  await page.getByRole('radio', { name: 'Point by point' }).check()

  await expect(page.getByText('For a week now the heating in my flat has stayed cold.')).toHaveCount(0)
  await page.getByRole('switch', { name: 'English' }).click()
  await expect(page.getByText('For a week now the heating in my flat has stayed cold.')).toBeVisible()
  await page.getByRole('switch', { name: 'Bangla' }).click()
  await expect(page.getByText('এক সপ্তাহ ধরে আমার ফ্ল্যাটের হিটার ঠান্ডা থাকছে।')).toBeVisible()
  await expect(page.getByText('AI translation').first()).toBeVisible()
  await expect(page.getByRole('table', { name: 'Phrases in this letter' })).toContainText('Leider muss ich mich darüber beschweren')

  await page.getByRole('button', { exact: true, name: 'Leider muss ich mich darüber beschweren' }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('button', { name: 'Practise this phrase' }).click()
  await expect(sheet.getByText("Done. This phrase is in today's review.")).toBeVisible()
  await sheet.getByRole('button', { name: 'Close' }).click()

  await page.getByRole('button', { name: 'Mark as studied' }).click()
  await expect(page.getByRole('button', { name: 'Studied. Tap to undo.' })).toBeVisible()
  await page.goto(study)
  await expect(page.getByRole('link', { name: /Die Heizung ist kalt/ })).toContainText('Studied')
  await page.goto('/en/exams/dtz-b1/practise')
  await expect(page.getByRole('link', { name: /Learning: Schreiben/ })).toContainText('1 of 1 studied')
  await page.context().close()
})

test('the letter fits and has no violation at 360 px in every state', async ({ browser }) => {
  test.slow()
  const page = await signedIn(browser, base, 'learner', { viewport: phone })
  await page.goto(letter)
  await page.getByRole('switch', { name: 'English' }).click()
  await page.getByRole('switch', { name: 'Bangla' }).click()
  await fine(page, 'point by point')
  await page.getByRole('button', { name: 'Highlight point 2' }).first().click()
  await fine(page, 'a highlight on')
  await page.getByRole('radio', { name: 'Full letter' }).check()
  await fine(page, 'full letter with a highlight')
  await page.getByRole('button', { exact: true, name: 'Leider muss ich mich darüber beschweren' }).click()
  // The one close button is there in every theme.
  for (const theme of themes) {
    await look(page, theme, 'light')
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Close' }), theme).toBeVisible()
  }
  await fine(page, 'the phrase sheet')
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await page.getByRole('radio', { name: 'Point by point' }).check()
  await page.goto(`/bn${letter.slice(3)}`)
  await page.getByRole('radio', { name: 'পুরো চিঠি' }).check()
  await fine(page, 'Bangla full letter')
  await page.getByRole('radio', { name: 'পয়েন্ট ধরে ধরে' }).check()
  await expect(page.getByRole('switch').first()).toHaveAccessibleName('বাংলা')
  await expect(page.getByRole('heading', { level: 3, name: /পয়েন্ট 1/ })).toBeAttached()
  await fine(page, 'Bangla interface')
  await page.context().close()
})

test('each section of the letter has its colour, in both views, under a highlight', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { viewport: phone })
  await page.goto(letter)
  const style = (selector: string, property: string) => page.locator(selector).evaluateAll((elements, property) => elements.map((element) => getComputedStyle(element).getPropertyValue(property)), property)
  for (const [theme, mode] of [['coded', 'light'], ['quiet', 'dark'], ['quiet-blue', 'light'], ['native', 'dark']] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: 'reduce' })
    await look(page, theme, mode)
    const solid = await Promise.all([1, 2, 3, 4, 5, 6].map((n) => tokenColour(page, `study-${n}`)))
    const soft = await Promise.all([1, 2, 3, 4, 5, 6].map((n) => tokenColour(page, `study-${n}-soft`)))
    expect(new Set(solid).size, theme).toBe(6)

    await page.getByRole('radio', { name: 'Point by point' }).check()
    expect(await style('.study-block', 'border-left-color'), theme).toEqual(solid)
    expect(await style('.study-block', 'border-left-width'), theme).toEqual(Array(6).fill('4px'))
    expect(await style('.study-block', 'background-color'), theme).toEqual(soft)
    expect(await style('.study-mark', 'background-color'), theme).toEqual(solid.slice(1, 5))
    expect(await style('.study-block .study-point-chip', 'background-color'), theme).toEqual(solid)
    expect(await style('.study-version[data-version="b1"]', 'border-left-color'), theme).toEqual(solid.slice(1, 5))
    expect(await style('.study-version[data-version="a2"]', 'border-left-color'), theme).toEqual(solid.slice(1, 5))

    // A highlighted sentence is on the highlighter with a bar, unlike its tinted block.
    await page.getByRole('button', { name: 'Highlight point 2' }).first().click()
    const highlighted = '.study-sentence[data-point="2"]'
    const marker = await tokenColour(page, 'highlight')
    expect(marker).not.toBe(soft[2])
    expect(new Set(await style(highlighted, 'background-color')), theme).toEqual(new Set([marker]))
    expect((await style(highlighted, 'box-shadow'))[0], theme).toContain('4px 0px 0px 0px inset')
    expect(await style('.study-sentence[data-point="3"]', 'background-color'), theme).not.toContain(marker)

    await page.getByRole('radio', { name: 'Full letter' }).check()
    const paragraphs = await style('.study-body .study-para', 'border-left-color')
    expect(paragraphs, theme).toEqual([0, 0, 1, 2, 3, 4, 5, 5].map((n) => solid[n]))
    expect(new Set(await style('.study-body .study-para', 'border-left-width')), theme).toEqual(new Set(['3px']))
    expect(new Set(await style(highlighted, 'background-color')), theme).toEqual(new Set([marker]))
    await page.getByRole('button', { name: 'Highlight point 2' }).filter({ visible: true }).first().click()
  }
  await page.context().close()
})

test('the numbers stay readable on paper and in forced colors', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { viewport: phone })
  await page.goto(letter)
  await page.getByRole('button', { name: 'Highlight point 2' }).first().click()
  const style = (selector: string, property: string, pseudo?: string) => page.locator(selector).first().evaluate((element, [property, pseudo]) => getComputedStyle(element, pseudo || null).getPropertyValue(property!), [property, pseudo])
  // A browser leaves backgrounds out of a print unless told: the numbers are written in the card colour on them.
  await page.emulateMedia({ media: 'print' })
  for (const [selector, pseudo] of [['.study-mark'], ['.study-point-chip'], ['.study-badge[aria-pressed="true"]', '::before']]) expect(await style(selector!, 'print-color-adjust', pseudo), selector).toBe('exact')
  // Forced colors drop shadows and backgrounds: the highlight and the pressed button keep a real line.
  await page.emulateMedia({ forcedColors: 'active', media: 'screen' })
  expect(await style('.study-sentence[data-point="2"]', 'border-left-width')).toBe('4px')
  expect(await style('.study-sentence[data-point="3"]', 'border-left-width')).toBe('0px')
  expect(await style('.study-badge[aria-pressed="true"]', 'border-top-width', '::before')).toBe('5px')
  expect(await style('.study-badge[aria-pressed="false"]', 'border-top-width', '::before')).toBe('2px')
  await page.context().close()
})

test('a phrase that wraps keeps its comma, and opens with the keyboard', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { viewport: { height: 844, width: 390 } })
  await page.goto(letter)
  const phrase = page.getByRole('button', { exact: true, name: 'Leider muss ich mich darüber beschweren' })
  for (const theme of themes) {
    await look(page, theme, 'light')
    await commaStays(phrase, theme)
  }
  await phrase.focus()
  for (const key of ['Enter', 'Space']) {
    await page.keyboard.press(key)
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
    await expect(phrase).toBeFocused()
  }
  await page.context().close()
})

test('a wide screen has no violation either', async ({ browser }) => {
  test.slow()
  const page = await signedIn(browser, base, 'learner', { viewport: phone })
  await page.goto(letter)
  for (const [width, height] of [[1536, 864], [2048, 1152]]) {
    await page.setViewportSize({ height, width })
    await fine(page, `${width} px`)
  }
  await page.context().close()
})

test('Practise, Learning, the list and the strategy page fit and have no violation at 360 px', async ({ browser }) => {
  test.slow()
  const page = await signedIn(browser, base, 'learner', { viewport: phone })
  for (const address of ['/en/exams/dtz-b1/practise', learning, '/bn/exams/dtz-b1/practise/learning', study, `${study}/how`, `/bn${study.slice(3)}`, `/bn${study.slice(3)}/how`]) {
    await page.goto(address)
    await fine(page, address)
  }
  // With German chosen, in both interfaces; the h1 is the German page's own, in German.
  for (const prefix of ['/en', '/bn']) {
    await page.goto(`${prefix}${study.slice(3)}/how`)
    await page.getByRole('radio', { name: 'Deutsch' }).check()
    await expect(page.locator('h1 [lang="de"]')).toBeVisible()
    await expect(page.locator('h1 [lang="de"]')).toHaveText('So funktioniert der Teil Schreiben')
    await expect(page.locator('h1 [lang="en"]')).toBeHidden()
    await fine(page, `${prefix} Deutsch`)
    await page.getByRole('radio', { name: 'English' }).check()
  }
  await page.context().close()
})

test('Practise and Learning in the redesigned look fit and have no violation at 360 px', async ({ browser }) => {
  test.slow()
  const page = await signedIn(browser, base, 'learner', { viewport: phone })
  const preview = (exam: boolean) => asAdmin(browser, base, async (request) => expect((await request.post('/api/globals/design-preview', { data: { exam } })).ok()).toBe(true))
  await preview(true)
  try {
    for (const prefix of ['/en', '/bn']) {
      for (const address of [`${prefix}/exams/dtz-b1/practise`, `${prefix}/exams/dtz-b1/practise/learning`]) {
        await page.goto(address)
        await expect(page.locator('.ds-seg-links a[aria-current="page"]')).toBeVisible()
        expect((await page.locator('.ds-seg-links a').first().boundingBox())!.height, address).toBeGreaterThanOrEqual(44)
        await fine(page, `redesigned ${address}`)
      }
    }
  } finally {
    await preview(false)
    await page.context().close()
  }
})

test('an account without the exam feature finds no page', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { features: [], viewport: phone })
  for (const address of [learning, study, `${study}/how`, letter]) expect((await page.goto(address))?.status(), address).toBe(404)
  // The addresses from before (#206) move for everybody, and end at no page too.
  for (const old of ['', '/how', '/beispiel-heizung']) expect((await page.goto(`/en/exams/dtz-b1/practise/writing/study${old}`))?.status(), old).toBe(404)
  await page.context().close()
})

test('the old study addresses redirect permanently to the new ones', async ({ request }) => {
  for (const [from, to] of [['', ''], ['/how', '/how'], ['/beispiel-heizung', '/letters/beispiel-heizung']]) {
    for (const locale of ['en', 'bn']) {
      const answer = await request.get(`${base()}/${locale}/exams/dtz-b1/practise/writing/study${from}`, { maxRedirects: 0 })
      expect(answer.status(), from).toBe(308)
      expect(new URL(answer.headers().location, base()).pathname).toBe(`/${locale}/exams/dtz-b1/practise/learning/writing${to}`)
    }
  }
})
