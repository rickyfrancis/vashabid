import { expect, test, type Page } from '@playwright/test'

import { accounts, asAdmin, axe, fine, overflow, signedIn, tokenColour } from './support/player'

/**
 * Listening to a study letter (#197) on a narrow phone, with the four recordings the example bundle carries: the
 * greeting, the two sentences of point 1 and one A2 sentence. The other sentences have none, so they have no button.
 */
const base = () => process.env.PLAYWRIGHT_TEST_BASE_URL ?? `http://localhost:${process.env.PORT ?? 3103}`
const letter = '/en/exams/dtz-b1/practise/learning/writing/letters/beispiel-heizung'
test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } })

test.afterAll(async ({ browser }) => {
  await asAdmin(browser, base, async (request) => {
    for (const id of accounts) await request.delete(`/api/users/${id}`)
  })
})

const listen = (page: Page) => page.getByRole('button', { name: 'Listen to this sentence' })
/** The sound has begun: the browser took the file. */
const sounding = (page: Page) => page.waitForFunction(() => { const audio = document.querySelector('audio'); return !!audio && !audio.paused && audio.currentTime > 0 })

test('a learner hears a sentence, the whole letter with the sentence marked, and stops it', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { viewport: { height: 740, width: 360 } })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const sounds: string[] = []
  page.on('response', (response) => void (/\/audio\/[^/]+$/.test(response.url()) && sounds.push(`${response.status()} ${response.headers()['cache-control']} ${response.headers()['content-type']}`)))
  await page.goto(letter)

  // Only the sentences that have a recording have a button: greeting, point 1 twice, and one A2 sentence.
  await expect(listen(page)).toHaveCount(4)
  expect(await overflow(page)).toBe(0)
  for (const button of await listen(page).all()) {
    const box = (await button.boundingBox())!
    expect(box.width, 'a hand-sized target').toBeGreaterThanOrEqual(44)
    expect(box.height).toBeGreaterThanOrEqual(44)
  }

  await listen(page).nth(1).click()
  await sounding(page)
  // The browser may ask for the file in parts.
  expect(sounds.length).toBeGreaterThan(0)
  expect(sounds.filter((sound) => !/^20[06] private, no-store audio\/mpeg$/.test(sound))).toEqual([])
  await expect(page.locator('[data-reading]')).toHaveCount(0)

  // The whole letter: the sentences with a recording in order, the one being read marked.
  await page.getByRole('button', { name: 'Read the letter' }).click()
  await expect(page.locator('[data-reading]')).toHaveCount(1)
  await expect(page.locator('[data-reading]')).toContainText('Sehr geehrte Damen und Herren')
  // Not the look of a highlighted point, and not colour alone: an outline, and room between it and the letters.
  const looks = () => page.locator('[data-reading]').evaluate((element) => { const { outlineStyle, outlineWidth, paddingLeft } = getComputedStyle(element); return { outline: `${outlineStyle} ${outlineWidth}`, padded: parseFloat(paddingLeft) > 0 } })
  // The theme lets properties change over a moment.
  await expect.poll(looks).toEqual({ outline: 'solid 2px', padded: true })
  await expect(page.locator('[data-reading]')).toContainText('Seit einer Woche', { timeout: 20_000 })
  await expect(page.locator('[data-reading]')).toContainText('Leider muss ich', { timeout: 20_000 })
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-reading]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Read the letter' })).toBeVisible()
  expect(await page.evaluate(() => document.querySelector('audio')!.paused)).toBe(true)

  // A single sentence can be stopped by touch: its own button says Stop while it plays.
  await listen(page).nth(1).click()
  await page.getByRole('button', { name: 'Stop' }).first().click()
  await expect(page.getByRole('button', { name: 'Stop' })).toHaveCount(0)

  // Stop with the button, and the full letter reads too.
  await page.getByRole('radio', { name: 'Full letter' }).check()
  // With a point highlighted too, the sentence being read differs from the others of that point.
  await page.getByRole('button', { name: 'Highlight point 1' }).filter({ visible: true }).first().click()
  await page.getByRole('button', { name: 'Read the letter' }).click()
  await expect(page.locator('[data-reading]')).toContainText('Sehr geehrte Damen und Herren')
  // The theme lets properties change over a moment.
  await expect.poll(looks).toEqual({ outline: 'solid 2px', padded: true })
  // Whichever sentence is read by now, one of the point that is not being read has the highlight and no outline.
  const others = page.locator('.study-sentence[data-point="1"]:not([data-reading])').first()
  await expect(others).toHaveCount(1)
  expect(await others.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe('none')
  await page.getByRole('button', { name: 'Stop' }).first().click()
  await expect(page.locator('[data-reading]')).toHaveCount(0)
  expect(await overflow(page)).toBe(0)
  expect((await axe(page)).map(({ id }) => id)).toEqual([])
  await page.context().close()
})

test('the sentence being read stays recognisable on the section colours, in every theme', async ({ browser }) => {
  test.slow()
  const page = await signedIn(browser, base, 'learner', { viewport: { height: 740, width: 360 } })
  await page.goto(letter)
  await page.getByRole('button', { name: 'Highlight point 1' }).first().click()
  await listen(page).first().waitFor()
  for (const view of ['Point by point', 'Full letter']) {
    await page.getByRole('radio', { name: view }).check()
    await page.getByRole('button', { name: 'Read the letter' }).click()
    await expect(page.locator('[data-reading]')).toContainText('Sehr geehrte Damen und Herren')
    // As slow as the browser plays, so that the same sentence is being read all the way through the checks.
    await page.evaluate(() => { document.querySelector('audio')!.playbackRate = 0.0625 })
    const outline = () => page.locator('[data-reading]').evaluate((element) => { const { outlineColor, outlineStyle, outlineWidth } = getComputedStyle(element); return { outlineColor, outlineStyle, outlineWidth } })
    // The theme lets properties change over a moment.
    await expect.poll(outline).toEqual({ outlineColor: await tokenColour(page, 'primary'), outlineStyle: 'solid', outlineWidth: '2px' })
    await fine(page, `${view}, reading with a highlight`)
    await expect(page.locator('[data-reading]')).toContainText('Sehr geehrte Damen und Herren')
    await page.getByRole('button', { name: 'Stop' }).first().click()
  }
  await page.context().close()
})

test('a sentence of the highlighted point that is being read shows both marks together', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { viewport: { height: 740, width: 360 } })
  await page.goto(letter)
  await page.getByRole('button', { name: 'Highlight point 1' }).first().click()
  for (const view of ['Point by point', 'Full letter']) {
    await page.getByRole('radio', { name: view }).check()
    await page.getByRole('button', { name: 'Read the letter' }).click()
    const read = page.locator('[data-reading]')
    // The greeting comes first, then the first sentence of point 1.
    await expect(read).toContainText('Seit einer Woche', { timeout: 20_000 })
    await page.evaluate(() => { document.querySelector('audio')!.playbackRate = 0.0625 })
    const looks = () => read.evaluate((element) => {
      const sentence = getComputedStyle(element)
      const text = getComputedStyle(element.querySelector('.study-text')!)
      return { background: sentence.backgroundColor, bar: sentence.boxShadow.includes('4px 0px 0px 0px inset'), outline: `${sentence.outlineStyle} ${sentence.outlineWidth}`, underline: `${text.textDecorationLine} ${text.textDecorationThickness}` }
    })
    await expect.poll(looks, view).toEqual({ background: await tokenColour(page, 'highlight'), bar: true, outline: 'solid 2px', underline: 'underline 3px' })
    await page.getByRole('button', { name: 'Stop' }).first().click()
  }
  await page.context().close()
})

test('the recording of a sentence is for accounts with the exam feature only, and only one that has one', async ({ browser }) => {
  const learner = await signedIn(browser, base, 'learner')
  const src = await (async () => {
    await learner.goto(letter)
    await listen(learner).first().click()
    await sounding(learner)
    return learner.evaluate(() => document.querySelector('audio')!.getAttribute('src')!)
  })()
  expect(src).toBe(`${letter}/audio/greeting`)
  expect((await learner.request.get(src)).status()).toBe(200)
  expect((await learner.request.get(`${letter}/audio/p2-1`)).status()).toBe(404)
  expect((await learner.request.get(`${letter}/audio/nobody`)).status()).toBe(404)
  await learner.context().close()

  const without = await signedIn(browser, base, 'learner', { features: [] })
  expect((await without.request.get(src)).status()).toBe(404)
  await without.context().close()
})
