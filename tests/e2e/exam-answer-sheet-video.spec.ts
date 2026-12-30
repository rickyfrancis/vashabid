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

/** The step of the sheet with this heading has begun: its heading has the focus and is in view, with nothing over it. */
async function beginsAt(page: Page, name: string) {
  const heading = main(page).getByRole('heading', { level: 2, name })
  await expect(heading).toBeFocused()
  await expect.poll(() => heading.evaluate((element) => {
    const { bottom, height, left, top } = element.getBoundingClientRect()
    return { inView: top >= 0 && bottom <= window.innerHeight, uncovered: document.elementFromPoint(left + 4, top + height / 2) === element }
  })).toEqual({ inView: true, uncovered: true })
}

/** The page has stopped scrolling: the site scrolls smoothly, so where a key takes it shows only a moment later. */
const settled = (page: Page) => page.evaluate(() => new Promise<void>((resolve) => {
  let last = -1
  let still = 0
  const look = () => {
    still = window.scrollY === last ? still + 1 : 0
    last = window.scrollY
    if (still > 15) resolve()
    else requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}))

/**
 * The sheet can be tapped. The server's page shows before that, and on a slow machine a tap made then is lost. Every load
 * of a sheet that a tap follows waits here.
 */
const ready = (page: Page) => expect.poll(() => paper(page).evaluate((element) => Object.keys(element).some((key) => key.startsWith('__react')))).toBe(true)

async function handIn(page: Page) {
  await main(page).getByRole('button', { name: 'Hand in and check' }).click()
  await main(page).getByRole('button', { name: 'Yes, hand in' }).click()
}

/** Begins a sheet of Hören 1, four questions, for the video with this id. */
async function begin(page: Page, videoId: string) {
  await page.goto(`${origin}/en/exams/dtz-b1/practise/sheets`)
  await main(page).getByLabel('Link or name of the book').fill(`https://youtu.be/${videoId}`)
  await main(page).getByLabel('Name of the test').fill(`Hören ${videoId}`)
  await main(page).getByRole('group', { name: 'Hören' }).getByRole('checkbox', { name: /^Teil 1/ }).check()
  await main(page).getByRole('button', { name: 'Start' }).click()
  await expect(page).toHaveURL(/\/practise\/sheets\/\d+$/)
  await ready(page)
}

/** Holds back every script, until the function given is called: the server's page stands there alone. */
async function holdScripts(page: Page) {
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route(/\/_next\/static\/.*\.js/, async (route) => {
    await held
    await route.continue()
  })
  return release
}

test.describe('before the page is ready', () => {
  // The service worker gives a page it controls the scripts it keeps, past what holds them back here.
  test.use({ serviceWorkers: 'block' })

  test('what is typed and ticked on the start page before it is ready is taken over', async ({ browser, page }) => {
    await standInForYouTube(page)
    await signIn(browser, page)
    // The server's page is there, and no script of it runs yet.
    const release = await holdScripts(page)
    await page.goto(`${origin}/en/exams/dtz-b1/practise/sheets`, { waitUntil: 'commit' })
    const link = main(page).getByLabel('Link or name of the book')
    await link.fill('https://youtu.be/plays-Vid08')
    await main(page).getByLabel('Town').fill('Musterstadt')
    const teil = main(page).getByRole('group', { name: 'Hören' }).getByRole('checkbox', { name: /^Teil 1/ })
    await teil.check()
    // A tap on Start now would load the page anew and lose all of it, so it takes none.
    await expect(main(page).getByRole('button', { name: 'Start' })).toBeDisabled()
    // And it does not fade in when it starts to: that would be seen on every load.
    await expect(main(page).getByRole('button', { name: 'Start' })).not.toHaveCSS('transition-property', /opacity|all/)
    expect(await link.evaluate((field) => Object.keys(field).some((key) => key.startsWith('__react')))).toBe(false)
    release()

    await expect(main(page).getByLabel('Name of the test')).toHaveValue('Hörübung plays-Vid08')
    await expect(main(page).getByLabel('Town')).toHaveValue('Musterstadt')
    await expect(teil).toBeChecked()
    await main(page).getByRole('button', { name: 'Start' }).click()
    await expect(page).toHaveURL(/\/practise\/sheets\/\d+$/)
    await expect(paper(page)).toBeVisible()
    await ready(page)

    // The sheet itself, loaded again with its scripts held: nothing on it takes a tap that would be lost.
    await page.unrouteAll()
    const releaseSheet = await holdScripts(page)
    await page.reload({ waitUntil: 'commit' })
    const controls = [
      main(page).getByRole('button', { name: /Play the video/ }),
      paper(page).getByRole('radiogroup', { name: 'Frage 1' }).getByRole('radio').first(),
      main(page).getByRole('button', { name: 'Hand in and check' }),
    ]
    for (const control of controls) await expect(control).toBeDisabled()
    await expect(controls[2]!).not.toHaveCSS('transition-property', /opacity|all/)
    releaseSheet()
    for (const control of controls) await expect(control).toBeEnabled()
  })
})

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
  await ready(page)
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
  await ready(page)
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
  { id: 'deny-Vid001', message: 'YouTube does not let this video play here.', name: 'YouTube does not let play here' },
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

for (const { link, what } of [{ link: 'https://youtu.be/plays-Vid05', what: 'with a video' }, { link: 'Musterbuch', what: 'without a video' }]) {
  test(`${what}, each new step of a sheet on a phone begins at its own heading`, async ({ browser, page }) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ height: 956, width: 440 })
    await standInForYouTube(page)
    await signIn(browser, page)
    await page.goto(`${origin}/en/exams/dtz-b1/practise/sheets`)
    await main(page).getByLabel('Link or name of the book').fill(link)
    await main(page).getByLabel('Name of the test').fill(`Schritte ${what}`)
    await main(page).getByRole('group', { name: 'Hören' }).getByRole('checkbox', { name: /^Teil 1/ }).check()
    await main(page).getByRole('button', { name: 'Start' }).click()
    await expect(page).toHaveURL(/\/practise\/sheets\/\d+$/)
    await ready(page)
    // All four: the key then knows every question, and the repeat below can score itself.
    for (const number of [1, 2, 3, 4]) await box(page, number, 'a').click()
    await saved(page)

    // From the end of the page each time, where the step before may well have left the learner.
    await scrollToEnd(page)
    await handIn(page)
    await beginsAt(page, 'Now compare with the solutions')
    await scrollToEnd(page)
    await main(page).getByRole('button', { name: 'Show my score' }).click()
    await beginsAt(page, 'Your score')
    await main(page).getByRole('button', { name: 'Correct the check' }).click()
    await beginsAt(page, 'Correct the check')
    await scrollToEnd(page)
    await main(page).getByRole('button', { name: 'Cancel' }).click()
    await beginsAt(page, 'Your score')
    await main(page).getByRole('button', { name: 'Correct the check' }).click()
    await scrollToEnd(page)
    await main(page).getByRole('button', { name: 'Save corrections' }).click()
    await beginsAt(page, 'Your score')

    // The repeat: the key knows everything it is asked, so the hand-in leads to the score.
    await main(page).getByRole('link', { name: 'Do it again' }).click()
    await main(page).getByRole('button', { name: 'Start' }).click()
    await expect(page).toHaveURL(/\/practise\/sheets\/\d+$/)
    await ready(page)
    await box(page, 1, 'a').click()
    await saved(page)
    await scrollToEnd(page)
    await handIn(page)
    await beginsAt(page, 'Your score')
  })
}

test('on a computer, what the keyboard moves to in the score is never behind the video', async ({ browser, page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ height: 600, width: 1280 })
  await standInForYouTube(page)
  await signIn(browser, page)
  await page.goto(`${origin}/en/exams/dtz-b1/practise/sheets`)
  await main(page).getByLabel('Link or name of the book').fill('https://youtu.be/plays-Vid06')
  await main(page).getByLabel('Name of the test').fill('Tastatur')
  await main(page).getByRole('group', { name: 'Hören' }).getByRole('checkbox', { name: 'All of Hören' }).check()
  await main(page).getByRole('button', { name: 'Start' }).click()
  await expect(page).toHaveURL(/\/practise\/sheets\/\d+$/)
  await ready(page)
  await playButton(page).click()
  await expect.poll(() => calls(page)).toEqual(['new plays-Vid06', 'play'])
  // Every other question answered: the ones between have a replay, so that the score is longer than the window.
  for (const [index, number] of [1, 3, 5, 7, 9].entries()) {
    await at(page, 60 * (index + 1))
    await box(page, number, 'a').click()
  }
  await saved(page)
  await handIn(page)
  await main(page).getByRole('button', { name: 'Show my score' }).click()
  await expect(main(page).getByRole('button', { name: /question 10$/ })).toBeVisible()

  await main(page).getByRole('link', { name: 'All sheets' }).last().focus()
  await scrollToEnd(page)
  const covered: string[] = []
  let steps = 0
  for (; steps < 20; steps += 1) {
    await page.keyboard.press('Shift+Tab')
    await settled(page)
    const focused = await page.evaluate(() => {
      const element = document.activeElement!
      if (!element.closest('.as-info')) return null
      const { height, left, top, width } = element.getBoundingClientRect()
      return { name: element.getAttribute('aria-label') ?? element.textContent, seen: element.contains(document.elementFromPoint(left + width / 2, top + height / 2)) }
    })
    if (!focused) break
    if (!focused.seen) covered.push(focused.name!)
  }
  expect(steps).toBeGreaterThan(5)
  expect(covered).toEqual([])
})

test('an encoded address of the start page or of a video’s sheet is not loaded again and again', async ({ browser, page }) => {
  await standInForYouTube(page)
  await signIn(browser, page)
  await begin(page, 'plays-Vid07')
  const id = new URL(page.url()).pathname.split('/').pop()!
  const loads: string[] = []
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.resourceType() === 'document' && request.frame() === page.mainFrame()) loads.push(request.url())
  })

  for (const path of [`sheets/${[...id].map((digit) => `%3${digit}`).join('')}`, '%73heets']) {
    loads.length = 0
    await page.goto(`${origin}/en/exams/dtz-b1/practise/${path}`, { waitUntil: 'networkidle' })
    // The page is there, and stays: one load, or one more.
    await page.waitForTimeout(3000)
    await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible()
    expect(loads.length, path).toBeLessThanOrEqual(2)
  }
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
          await ready(page)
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
