import { expect, test, type Page } from '@playwright/test'

import { contrastRatio } from '../../src/features/design/palette'
import { accounts, asAdmin, axe, commaStays, look, overflow, signedIn, themes, tokenColour } from './support/player'

/** The study modes of a study letter (#196) on a narrow phone: variants, assemble and write. */
const base = () => process.env.PLAYWRIGHT_TEST_BASE_URL ?? `http://localhost:${process.env.PORT ?? 3103}`
const letter = '/en/exams/dtz-b1/practise/learning/writing/letters/beispiel-heizung'
const phone = { height: 740, width: 360 }

test.afterAll(async ({ browser }) => {
  await asAdmin(browser, base, async (request) => {
    for (const id of accounts) await request.delete(`/api/users/${id}`)
  })
})

/** Nothing wider than the small phone and no violation, in every theme and mode, with reduced motion. */
async function fine(page: Page, state: string) {
  for (const theme of themes) {
    for (const mode of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: mode, reducedMotion: 'reduce' })
      await look(page, theme, mode)
      await page.evaluate(() => document.adoptedStyleSheets[0].insertRule('.ds-tabbar, .ds-topbar, .ds-public-header, nav.sticky, header.sticky { position: static !important }'))
      expect(await overflow(page), `${state} ${theme} ${mode}: wider than the screen`).toBe(0)
      expect((await axe(page)).map(({ id, nodes }) => `${id} ${nodes.map(({ target }) => target.join(' ')).slice(0, 2).join(', ')}`), `${state} ${theme} ${mode}`).toEqual([])
    }
  }
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await look(page, 'coded', 'light')
}

const mode = (page: Page, name: string) => page.getByRole('radio', { name, exact: true }).check()

test('variants: a phrase cycles through its options and the sentence reads on; reset puts it back', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { viewport: phone })
  await page.goto(letter)
  await expect(page.getByRole('radio', { name: 'Read' })).toBeChecked()
  await mode(page, 'Variants')
  const variants = page.getByRole('region', { name: 'Variants' })
  await variants.getByRole('button', { name: /^Deshalb bitte ich Sie\s*, option 1 of 3/ }).focus()
  await page.keyboard.press('Enter')
  await expect(variants.getByRole('button', { name: /^Aus diesem Grund bitte ich Sie\s*, option 2 of 3/ })).toBeFocused()
  await expect(variants.getByRole('status')).toContainText('Aus diesem Grund bitte ich Sie, die Heizung bis nächsten Freitag reparieren zu lassen.')
  await page.keyboard.press('Space')
  await expect(variants.getByRole('button', { name: /option 3 of 3/ })).toBeVisible()
  await variants.getByRole('button', { name: 'Reset all sentences' }).click()
  await expect(variants.getByRole('button', { name: /^Deshalb bitte ich Sie\s*, option 1 of 3/ })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('radio', { name: 'Read' })).toBeChecked()
  await page.context().close()
})

test('assemble: select, place, take back, check, again, with the keyboard', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { viewport: phone })
  await page.goto(letter)
  await mode(page, 'Assemble')
  const region = page.getByRole('region', { name: 'Assemble' })
  const pool = region.getByRole('list', { name: 'Sentences to place' })
  await expect(pool.getByRole('button')).toHaveCount(11)
  const first = pool.getByRole('button').first()
  const text = (await first.textContent())!
  await first.focus()
  await page.keyboard.press('Enter')
  await expect(region.getByRole('status')).toContainText(`Selected: ${text}`)
  await region.getByRole('button', { name: 'Place here: Closing' }).focus()
  await page.keyboard.press('Enter')
  await expect(region.getByRole('status')).toContainText('Placed in Closing')
  await expect(pool.getByRole('button')).toHaveCount(10)
  await region.getByRole('button', { name: /^Take back/ }).click()
  await expect(pool.getByRole('button')).toHaveCount(11)

  await first.click()
  await region.getByRole('button', { name: 'Place here: Closing' }).click()
  await region.getByRole('button', { name: 'Check' }).click()
  await expect(region.getByRole('group', { name: 'Closing' })).toContainText(/Right|Wrong/)
  await expect(region.getByRole('status')).toContainText(/of 1 placed sentence is right\. 10 sentences are still to place\./)
  await region.getByRole('button', { name: 'Again' }).click()
  await expect(pool.getByRole('button')).toHaveCount(11)
  await page.context().close()
})

test('write: the draft is kept on the device until it is cleared, and Compare shows both texts', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { viewport: phone })
  await page.goto(letter)
  await mode(page, 'Write')
  const region = page.getByRole('region', { name: 'Write' })
  await region.getByRole('checkbox').nth(1).check()
  await region.getByRole('textbox', { name: 'Your letter' }).fill('Sehr geehrte Damen und Herren, meine Heizung ist kaputt.')
  await expect(region.getByText('9 words')).toBeVisible()
  await page.reload({ waitUntil: 'networkidle' })
  await mode(page, 'Write')
  await expect(region.getByRole('textbox', { name: 'Your letter' })).toHaveValue('Sehr geehrte Damen und Herren, meine Heizung ist kaputt.')
  await expect(region.getByRole('checkbox').nth(1)).toBeChecked()

  await region.getByRole('button', { name: 'Compare' }).click()
  await expect(region.getByRole('group', { name: 'Compare' })).toContainText('meine Heizung ist kaputt')
  await expect(region.getByRole('region', { name: 'The study letter' })).toContainText('Seit einer Woche bleibt die Heizung in meiner Wohnung kalt.')
  await expect(region.getByRole('link', { name: 'Letter practice' })).toBeVisible()

  await region.getByRole('button', { name: 'Clear my text' }).click()
  await page.reload({ waitUntil: 'networkidle' })
  await mode(page, 'Write')
  await expect(region.getByRole('textbox', { name: 'Your letter' })).toHaveValue('')
  await page.context().close()
})

test('the modes carry the section colours; a sentence still to place has none', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { viewport: phone })
  await page.goto(letter)
  const style = (selector: string, property: string) => page.locator(selector).evaluateAll((elements, property) => elements.map((element) => getComputedStyle(element).getPropertyValue(property)), property)
  for (const [theme, scheme] of [['coded', 'light'], ['quiet', 'dark'], ['quiet-blue', 'light'], ['native', 'dark']] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    await look(page, theme, scheme)
    const solid = await Promise.all([1, 2, 3, 4, 5, 6].map((n) => tokenColour(page, `study-${n}`)))
    const soft = await Promise.all([1, 2, 3, 4, 5, 6].map((n) => tokenColour(page, `study-${n}-soft`)))

    await mode(page, 'Variants')
    expect(await style('.study-mode-block', 'border-left-color'), theme).toEqual(solid)
    expect(await style('.study-mode-block', 'background-color'), theme).toEqual(soft)

    await mode(page, 'Assemble')
    expect(await style('.study-mode-block', 'border-left-color'), theme).toEqual(solid)
    expect(await style('.study-mode-block', 'background-color'), theme).toEqual(soft)
    expect(await style('.study-mode-block .study-point-chip', 'background-color'), theme).toEqual(solid)
    for (const property of ['border-left-color', 'background-color']) {
      for (const colour of await style('.study-assemble-item', property)) expect([...solid, ...soft], theme).not.toContain(colour)
    }
    await page.locator('.study-assemble-item').first().click()
    await page.getByRole('button', { name: 'Place here: Point 3' }).click()
    await page.getByRole('button', { name: 'Check' }).click()
    expect(await style('.study-assemble-placed li', 'border-left-color'), theme).toEqual([solid[3]])

    await mode(page, 'Write')
    expect(await style('.study-check-point .study-mark', 'background-color'), theme).toEqual(solid.slice(1, 5))
    await page.getByRole('textbox', { name: 'Your letter' }).fill('Hallo')
    await page.getByRole('button', { name: 'Compare' }).click()
    expect(await style('.study-mode-part', 'border-left-color'), theme).toEqual(solid)
    expect(solid, theme).not.toContain((await style('.study-write-compare > .study-mode-block:first-child', 'border-left-color'))[0])
    await page.getByRole('button', { name: 'Clear my text' }).click()
  }
  await page.context().close()
})

test('controls on the tints keep an edge and a fill of their own, in every theme', async ({ browser }) => {
  test.slow()
  const page = await signedIn(browser, base, 'learner', { viewport: phone })
  await page.goto(letter)
  const style = (selector: string, property: string) => page.locator(selector).first().evaluate((element, property) => getComputedStyle(element).getPropertyValue(property), property)
  for (const theme of themes) {
    for (const scheme of ['light', 'dark'] as const) {
      const state = `${theme} ${scheme}`
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await look(page, theme, scheme)
      const surface = await tokenColour(page, 'ds-surface')
      await mode(page, 'Variants')
      expect(await style('.study-variant', 'background-color'), state).toBe(surface)
      await mode(page, 'Assemble')
      await page.locator('.study-assemble-item').first().click()
      const button = '.study-mode-block[data-section="6"] .ds-btn-secondary'
      expect(await style(button, 'background-color'), state).toBe(surface)
      expect(await style(button, 'border-top-style'), state).toBe('solid')
      expect(parseFloat(await style(button, 'border-top-width')), state).toBeGreaterThanOrEqual(1)
      expect(contrastRatio(await style(button, 'border-top-color'), await style('.study-mode-block[data-section="6"]', 'background-color')), state).toBeGreaterThanOrEqual(3)
      await page.getByRole('button', { name: 'Place here: Closing' }).click()
      await page.getByRole('button', { name: 'Check' }).click()
      // The verdict's pill stands out from the tint it lies on, even where the tones are the same.
      const pill = '.study-assemble-why .ds-badge'
      expect(await style(pill, 'background-color'), state).toBe(surface)
      expect(await style(pill, 'border-top-style'), state).toBe('solid')
      expect(contrastRatio(await style(pill, 'border-top-color'), await style('.study-mode-block[data-section="6"]', 'background-color')), state).toBeGreaterThanOrEqual(3)
      await mode(page, 'Read')
    }
  }
  await page.context().close()
})

test('a variant keeps its comma and turns with the keyboard', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { viewport: { height: 844, width: 390 } })
  await page.goto(letter)
  await mode(page, 'Variants')
  const variant = page.getByRole('button', { name: /bitte ich Sie/ })
  for (const theme of themes) {
    await look(page, theme, 'light')
    // A paragraph no wider than the variant itself: the hardest place for the comma that follows it.
    await variant.evaluate((element) => {
      const paragraph = element.closest('p')!
      paragraph.style.width = ''
      paragraph.style.width = `${Math.ceil(element.getClientRects()[0].width) + 2}px`
    })
    await commaStays(variant, theme)
  }
  await variant.focus()
  await page.keyboard.press('Space')
  await expect(variant).toContainText('option 2 of 3')
  await page.context().close()
})

test('a variant over two lines has a box a finger can hit on each, and the lines do not overlap', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { viewport: { height: 844, width: 390 } })
  await page.goto(letter)
  await mode(page, 'Variants')
  const variant = page.getByRole('button', { name: /bitte ich Sie/ })
  for (const theme of themes) {
    await look(page, theme, 'light')
    const { lineHeight, lines } = await variant.evaluate((element) => {
      const paragraph = element.closest('p')!
      paragraph.style.width = ''
      // Narrower than the variant, so that it breaks.
      paragraph.style.width = `${Math.ceil(element.getClientRects()[0].width * 0.7)}px`
      const style = getComputedStyle(paragraph)
      return { lineHeight: parseFloat(style.lineHeight) / parseFloat(style.fontSize), lines: [...element.getClientRects()].map(({ bottom, height, top }) => ({ bottom, height, top })) }
    })
    expect(lines.length, theme).toBeGreaterThanOrEqual(2)
    for (const [index, line] of lines.entries()) {
      expect(line.height, theme).toBeGreaterThanOrEqual(32)
      if (index > 0) expect(line.top, `${theme}: line ${index + 1} covers the one above`).toBeGreaterThanOrEqual(lines[index - 1].bottom - 0.5)
    }
    // The paragraph still reads as one.
    expect(lineHeight, theme).toBeLessThanOrEqual(2.2)
  }
  await page.context().close()
})

test('a button on a tint still answers to the pointer, in every theme', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { viewport: phone })
  await page.goto(letter)
  await mode(page, 'Assemble')
  await page.locator('.study-assemble-item').first().click()
  const button = page.getByRole('button', { name: 'Place here: Closing' })
  const looks = () => button.evaluate((element) => { const { backgroundColor, borderTopColor } = getComputedStyle(element); return `${backgroundColor} ${borderTopColor}` })
  for (const theme of themes) {
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await page.mouse.move(0, 0)
      await look(page, theme, scheme)
      const resting = await looks()
      await button.hover()
      await expect.poll(looks, `${theme} ${scheme}`).not.toBe(resting)
    }
  }
  await page.context().close()
})

test('every mode fits at 360 px and has no violation in all themes, light and dark', async ({ browser }) => {
  test.slow()
  const page = await signedIn(browser, base, 'learner', { viewport: phone })
  await page.goto(letter)
  await fine(page, 'read with the switch')
  await mode(page, 'Variants')
  await page.getByRole('button', { name: /^Deshalb bitte ich Sie/ }).click()
  await fine(page, 'variants')
  await mode(page, 'Assemble')
  const region = page.getByRole('region', { name: 'Assemble' })
  await region.getByRole('list', { name: 'Sentences to place' }).getByRole('button').first().click()
  await fine(page, 'assemble with a sentence selected')
  await region.getByRole('button', { name: 'Place here: Point 1' }).click()
  await region.getByRole('button', { name: 'Check' }).click()
  await fine(page, 'assemble checked')
  await mode(page, 'Write')
  await page.getByRole('textbox', { name: 'Your letter' }).fill('Seit einer Woche bleibt die Heizung in meiner Wohnung kalt.')
  await page.getByRole('button', { name: 'Compare' }).click()
  await fine(page, 'write with a comparison')
  await page.goto('/bn/exams/dtz-b1/practise/learning/writing/letters/beispiel-heizung')
  await page.getByRole('radio', { name: 'সাজান' }).check()
  await fine(page, 'Bangla assemble')
  await page.getByRole('radio', { name: 'লিখুন' }).check()
  await fine(page, 'Bangla write')
  await page.context().close()
})

test('a wide screen shows her text beside the letter', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { viewport: phone })
  await page.goto(letter)
  await mode(page, 'Write')
  await page.getByRole('textbox', { name: 'Your letter' }).fill('Hallo')
  await page.getByRole('button', { name: 'Compare' }).click()
  const [yours, model] = await Promise.all([page.getByRole('region', { name: 'Your text' }).boundingBox(), page.getByRole('region', { name: 'The study letter' }).boundingBox()])
  expect(model!.y).toBeGreaterThan(yours!.y + yours!.height - 1)
  await page.setViewportSize({ height: 800, width: 1100 })
  const [wideYours, wideModel] = await Promise.all([page.getByRole('region', { name: 'Your text' }).boundingBox(), page.getByRole('region', { name: 'The study letter' }).boundingBox()])
  expect(wideModel!.x).toBeGreaterThan(wideYours!.x + wideYours!.width - 1)
  await page.context().close()
})

test('with the full letter chosen, the modes keep their headings and have no violation', async ({ browser }) => {
  test.slow()
  const page = await signedIn(browser, base, 'learner', { viewport: phone })
  await page.goto(letter)
  await page.getByRole('radio', { name: 'Full letter' }).check()
  await mode(page, 'Variants')
  await expect(page.getByRole('region', { name: 'Variants' }).getByRole('heading', { level: 3 })).toHaveCount(6)
  for (const heading of await page.getByRole('region', { name: 'Variants' }).getByRole('heading', { level: 3 }).all()) await expect(heading).toBeVisible()
  await fine(page, 'variants in the full view')
  await mode(page, 'Assemble')
  const region = page.getByRole('region', { name: 'Assemble' })
  for (const heading of await region.getByRole('heading', { level: 3 }).all()) await expect(heading).toBeVisible()
  await expect(region.getByRole('group', { name: 'Point 1' }).getByRole('heading', { level: 3 })).toBeVisible()
  await fine(page, 'assemble in the full view')
  await mode(page, 'Write')
  await page.getByRole('textbox', { name: 'Your letter' }).fill('Hallo')
  await page.getByRole('button', { name: 'Compare' }).click()
  for (const heading of await page.getByRole('region', { name: 'Write' }).getByRole('heading', { level: 3 }).all()) await expect(heading).toBeVisible()
  await fine(page, 'write in the full view')
  await page.goto('/bn/exams/dtz-b1/practise/learning/writing/letters/beispiel-heizung')
  await page.getByRole('radio', { name: 'ভিন্ন রূপ' }).check()
  await fine(page, 'Bangla variants in the full view')
  await page.context().close()
})

test('assemble keeps the focus on the next sentence after a placement', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { viewport: phone })
  await page.goto(letter)
  await mode(page, 'Assemble')
  const region = page.getByRole('region', { name: 'Assemble' })
  const pool = region.getByRole('list', { name: 'Sentences to place' })
  await pool.getByRole('button').first().focus()
  await page.keyboard.press('Enter')
  await region.getByRole('button', { name: 'Place here: Opening' }).focus()
  await page.keyboard.press('Enter')
  await expect(pool.getByRole('button').first()).toBeFocused()
  await page.context().close()
})
