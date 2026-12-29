import path from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Browser, type Page } from '@playwright/test'

import { hasBuild, startApp } from './support/app-server'
import { policyErrors } from './support/policy-errors'
import { standInForYouTube } from './support/youtube-player'

/**
 * The video, its title and the town on the answer sheet (#257). YouTube is stood in for, in the browser and in the app,
 * so the app is one of the test's own. Everything typed here is invented, and so is every video's id.
 */
const password = 'a-long-enough-password'
const phone = { height: 740, width: 360 }

// The production build: only there are the pages' own policies the ones that are served.
test.skip(!hasBuild && !process.env.CI, 'needs the production build: run `pnpm build` first')
test.use({ viewport: phone })

let app: Awaited<ReturnType<typeof startApp>>
let origin: string

test.beforeAll(async () => {
  app = await startApp({ HTTPS_ONLY: '', NODE_OPTIONS: `--import=${path.resolve('tests/e2e/support/youtube-stand-in.mjs')}` })
  origin = `http://localhost:${app.port}`
})
test.afterAll(() => app?.stop())

/** A new learner, signed in on this page. */
async function signIn(browser: Browser, page: Page) {
  const email = `video-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  const admin = await browser.newContext()
  const signedIn = await admin.request.post(`${origin}/api/users/login`, { data: { email: 'admin@vashabid.local', password: 'change-me-in-development' } })
  expect(signedIn.ok()).toBe(true)
  const created = await admin.request.post(`${origin}/api/users`, {
    data: { accountStatus: 'active', displayName: 'Video learner', email, exams: ['dtz-b1'], features: [], startPage: 'dtz-b1', password, role: 'learner', supportMode: 'en', uiLocale: 'en' },
  })
  expect(created.status()).toBe(201)
  await admin.close()
  expect((await page.request.post(`${origin}/api/users/login`, { data: { email, password } })).ok()).toBe(true)
}

const main = (page: Page) => page.getByRole('main')
const paper = (page: Page) => page.getByRole('region', { name: 'Antwortbogen' })
const box = (page: Page, number: number, letter: string) => paper(page).locator(`[data-box="${number}-${letter}"]`)
const playButton = (page: Page) => main(page).getByRole('button', { name: /^Play the video/ })
const player = (page: Page) => main(page).locator('iframe[title="Stand-in player"]')
const videoStatus = (page: Page) => main(page).getByRole('status', { name: 'Video' })
const saved = (page: Page) => expect(main(page).getByText('Saved', { exact: true })).toBeVisible({ timeout: 15_000 })
const calls = (page: Page) => page.evaluate(() => (window as unknown as { __calls: string[] }).__calls)
const at = (page: Page, seconds: number) => page.evaluate((time) => void ((window as unknown as { __player: { time: number } }).__player.time = time), seconds)

async function looksRight(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
  // The player's own page is YouTube's (here the stand-in's).
  const { violations } = await new AxeBuilder({ page }).exclude('iframe').analyze()
  expect(violations).toEqual([])
}

/** What YouTube asks of a page: the player is 200 px high at least, in view, with nothing on top of it. */
async function playerIsClear(page: Page) {
  await expect.poll(() => player(page).evaluate((frame) => {
    const { bottom, height, left, right, top, width } = frame.getBoundingClientRect()
    const points = [0.02, 0.5, 0.98].flatMap((x) => [0.02, 0.5, 0.98].map((y) => [left + width * x, top + height * y]))
    return { inView: top >= 0 && bottom <= window.innerHeight && left >= 0 && right <= window.innerWidth, isHigh: height >= 200, covered: points.filter(([x, y]) => document.elementFromPoint(x, y) !== frame).length }
  })).toEqual({ covered: 0, inView: true, isHigh: true })
}

/** Down to the end of the page, and there: `mouse.wheel` returns before anything has moved. */
async function scrollToEnd(page: Page) {
  await page.evaluate(() => window.scrollTo({ behavior: 'instant', top: document.documentElement.scrollHeight }))
  await expect.poll(() => page.evaluate(() => Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight && scrollY > 0)).toBe(true)
}

/** Nothing of the sheet shows above the video that stays at the top: the video, or what fills the gap over it. */
async function nothingAbove(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const video = document.querySelector('.as-video')!
    const { left, width } = video.getBoundingClientRect()
    return document.elementFromPoint(left + width / 2, 1)?.closest('.as-video') === video
  })).toBe(true)
}

/** Begins a sheet of Hören 1, four questions, for the video with this id. */
async function begin(page: Page, videoId: string) {
  await page.goto(`${origin}/en/exams/dtz-b1/practise/sheets`)
  await main(page).getByLabel('Link or name of the book').fill(`https://youtu.be/${videoId}`)
  await main(page).getByLabel('Name of the test').fill(`Hören ${videoId}`)
  await main(page).getByRole('group', { name: 'Hören' }).getByRole('checkbox', { name: /^Teil 1/ }).check()
  await main(page).getByRole('button', { name: 'Start' }).click()
  await expect(page).toHaveURL(/\/practise\/sheets\/\d+$/)
  await expect(paper(page)).toBeVisible()
}

test('a video plays inside its sheet, each answer keeps its moment, and a wrong one is played again', async ({ browser, context, page }) => {
  test.setTimeout(120_000)
  const asked = await standInForYouTube(page)
  const refused = policyErrors(context)
  await signIn(browser, page)
  await context.grantPermissions(['geolocation'], { origin })
  await context.setGeolocation({ latitude: 52.481234, longitude: 13.435678 })

  // Reached by the link of Practise: the start page is loaded with its own policy, which may ask for the location.
  await page.goto(`${origin}/en/exams/dtz-b1/practise`)
  await main(page).getByRole('link', { name: /Open the answer sheet/ }).click()
  await expect(page).toHaveURL(/\/practise\/sheets$/)

  await main(page).getByLabel('Link or name of the book').fill('https://youtu.be/plays-Vid01')
  await expect(main(page).getByLabel('Name of the test')).toHaveValue('Hörübung plays-Vid01')

  const sent: string[] = []
  page.on('request', (request) => sent.push(`${request.url()} ${request.postData() ?? ''}`))
  await main(page).getByRole('button', { name: 'Use my location' }).click()
  await expect(main(page).getByLabel('Town')).toHaveValue('Berlin')
  // Two places leave the device, in the body of a request, never in an address.
  expect(sent.filter((request) => request.includes('[52.48,13.44]'))).toHaveLength(1)
  expect(sent.filter((request) => /481234|435678/.test(request))).toEqual([])
  await looksRight(page)

  await main(page).getByRole('group', { name: 'Hören' }).getByRole('checkbox', { name: /^Teil 1/ }).check()
  await main(page).getByRole('button', { name: 'Start' }).click()
  await expect(page).toHaveURL(/\/practise\/sheets\/\d+$/)
  const sheet = page.url()
  await expect(playButton(page)).toBeVisible()
  await looksRight(page)
  // Nothing has been asked of YouTube before the tap.
  expect(asked).toEqual([])

  await playButton(page).click()
  await expect(player(page)).toBeVisible()
  await expect.poll(() => calls(page)).toEqual(['new plays-Vid01', 'play'])
  await playerIsClear(page)

  await at(page, 95)
  await box(page, 1, 'a').click()
  await at(page, 150)
  await box(page, 2, 'b').click()
  await at(page, 215)
  await box(page, 3, 'c').click()
  // Far down the sheet the video is still in view, and nothing lies on it.
  await scrollToEnd(page)
  await playerIsClear(page)
  await nothingAbove(page)
  await saved(page)
  await looksRight(page)

  await main(page).getByRole('button', { name: 'Hand in and check' }).click()
  await main(page).getByRole('button', { name: 'Yes, hand in' }).click()
  await expect(main(page).getByRole('heading', { name: 'Now compare with the solutions' })).toBeVisible()
  // Question 2 was wrong, and c was right.
  await box(page, 2, 'b').click()
  await box(page, 2, 'c').click()
  await saved(page)
  await main(page).getByRole('button', { name: 'Show my score' }).click()
  await expect(main(page).getByText('2 / 4', { exact: true })).toBeVisible()
  // Marking, handing in and checking neither moved nor loaded the video anew.
  expect(await calls(page)).toEqual(['new plays-Vid01', 'play'])

  // From the moment of the question before it; for the empty one, from that of the third, 215 s.
  await main(page).getByRole('button', { name: 'Replay from 1:35, question 2' }).click()
  await expect.poll(() => calls(page)).toEqual(['new plays-Vid01', 'play', 'seek 95', 'play'])
  await playerIsClear(page)
  await expect(main(page).getByRole('button', { name: 'Replay from 3:35, question 4' })).toBeVisible()
  await looksRight(page)

  // A visit of its own loads the player with the first replay.
  asked.length = 0
  await page.goto(sheet)
  await expect(playButton(page)).toBeVisible()
  expect(asked).toEqual([])
  await main(page).getByRole('button', { name: 'Replay from 1:35, question 2' }).click()
  await expect.poll(() => calls(page)).toEqual(['new plays-Vid01', 'seek 95', 'play'])
  expect(refused).toEqual([])

  // The way back to the start page loads it anew, with its leave to ask for the location.
  await main(page).getByRole('link', { name: 'All sheets' }).first().click()
  await expect(page).toHaveURL(/\/practise\/sheets$/)
  await main(page).getByRole('button', { name: 'Use my location' }).click()
  await expect(main(page).getByLabel('Town')).toHaveValue('Berlin')
})

for (const { id, message, name } of [
  { id: 'deny-Vid001', message: 'Its owner does not let this video play here.', name: 'its owner does not let play elsewhere' },
  { id: 'gone-Vid001', message: 'This video is not on YouTube any more.', name: 'is removed' },
]) {
  test(`a video that ${name}: the sheet says so, offers YouTube and works as before`, async ({ browser, page }) => {
    await standInForYouTube(page)
    await signIn(browser, page)
    await begin(page, id)
    await playButton(page).click()

    await expect(videoStatus(page)).toHaveText(message)
    await expect(main(page).getByRole('link', { name: /Open it on YouTube/ })).toHaveAttribute('href', `https://youtu.be/${id}`)
    await expect(player(page)).toHaveCount(0)
    await box(page, 1, 'a').click()
    await saved(page)
    await looksRight(page)
    await page.reload()
    await expect(box(page, 1, 'a')).toHaveAttribute('aria-checked', 'true')
  })
}

test('where YouTube can’t be reached the sheet says so, works, and tries again', async ({ browser, page }) => {
  await signIn(browser, page)
  await standInForYouTube(page, { isOffline: true })
  await begin(page, 'plays-Vid02')
  await playButton(page).click()

  await expect(videoStatus(page)).toHaveText('YouTube could not be reached. Check your connection.')
  await expect(main(page).getByRole('link', { name: /Open it on YouTube/ })).toBeVisible()
  await box(page, 1, 'b').click()
  await saved(page)
  await looksRight(page)

  await page.unrouteAll()
  await standInForYouTube(page)
  await main(page).getByRole('button', { name: 'Try again' }).click()
  await expect(player(page)).toBeVisible()
  await expect.poll(() => calls(page)).toEqual(['new plays-Vid02', 'play'])
})

test('a declined location and a video without a title leave both to type', async ({ browser, page }) => {
  await standInForYouTube(page)
  await signIn(browser, page)
  await page.goto(`${origin}/en/exams/dtz-b1/practise/sheets`)
  await main(page).getByLabel('Link or name of the book').fill('https://youtu.be/gone-Vid002')
  await main(page).getByRole('button', { name: 'Use my location' }).click()

  await expect(main(page).getByRole('status', { name: 'Location' })).toHaveText('Your location is not allowed here. Type your town.')
  await expect(main(page).getByLabel('Name of the test')).toHaveValue('')
  await expect(main(page).getByLabel('Town')).toHaveValue('')
})

test('on a computer the video stands beside the sheet and stays in view', async ({ browser, page }) => {
  await page.setViewportSize({ height: 1080, width: 1920 })
  await standInForYouTube(page)
  await signIn(browser, page)
  await begin(page, 'plays-Vid03')
  await playButton(page).click()
  await playerIsClear(page)

  const [video, sheet] = await Promise.all([player(page).boundingBox(), paper(page).boundingBox()])
  expect(video!.x + video!.width).toBeLessThan(sheet!.x)
  // The shape of a video, with no bars above and below it.
  expect(video!.width / video!.height).toBeCloseTo(16 / 9, 1)
  await scrollToEnd(page)
  await playerIsClear(page)
  await nothingAbove(page)
  await looksRight(page)
})

/** The new design for everyone, or for admins alone again (the four themes and the app frame belong to it). */
async function switchNewDesign(browser: Browser, on: boolean) {
  const admin = await browser.newContext()
  expect((await admin.request.post(`${origin}/api/users/login`, { data: { email: 'admin@vashabid.local', password: 'change-me-in-development' } })).ok()).toBe(true)
  expect((await admin.request.post(`${origin}/api/globals/design-preview`, { data: { exam: on, frame: on, players: on } })).ok()).toBe(true)
  await admin.close()
}

test.describe('in the new design', () => {
  test.beforeAll(({ browser }) => switchNewDesign(browser, true))
  test.afterAll(({ browser }) => switchNewDesign(browser, false))

  test('the video’s sheet and its start page in four themes, light and dark: the player clear, no axe violation, nothing sticks out', async ({ browser, page }) => {
    test.setTimeout(300_000)
    await standInForYouTube(page)
    await signIn(browser, page)
    const { user } = (await (await page.request.get(`${origin}/api/users/me`)).json()) as { user: { id: number } }
    await begin(page, 'plays-Vid04')
    const sheet = page.url()
    await playButton(page).click()
    await expect.poll(() => calls(page)).toEqual(['new plays-Vid04', 'play'])
    await at(page, 95)
    await box(page, 1, 'a').click()
    await saved(page)
    await main(page).getByRole('button', { name: 'Hand in and check' }).click()
    await main(page).getByRole('button', { name: 'Yes, hand in' }).click()
    await main(page).getByRole('button', { name: 'Show my score' }).click()
    const replay = main(page).getByRole('button', { name: 'Replay from 1:35, question 2' })
    await expect(replay).toBeVisible()

    // A large phone upright and sideways, a small one, a computer.
    const sizes = [{ height: 956, width: 440 }, { height: 440, width: 956 }, phone, { height: 1080, width: 1920 }]
    for (const theme of ['coded', 'quiet', 'quiet-blue', 'native']) {
      for (const colorMode of ['light', 'dark']) {
        expect((await page.request.patch(`${origin}/api/users/${user.id}`, { data: { colorMode, theme } })).ok()).toBe(true)
        for (const viewport of sizes) {
          await page.setViewportSize(viewport)
          await page.goto(sheet)
          await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
          await replay.click()
          await playerIsClear(page)
          await scrollToEnd(page)
          await playerIsClear(page)
          await nothingAbove(page)
          await looksRight(page)

          await page.goto(`${origin}/en/exams/dtz-b1/practise/sheets`)
          await expect(main(page).getByRole('button', { name: 'Use my location' })).toBeVisible()
          await looksRight(page)
        }
      }
    }
  })
})
