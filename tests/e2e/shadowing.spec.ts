import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test'

// Shadowing (#87) on the seed fixture: batch 1 has 115 recorded examples; by
// rank, the first are two of "sein". The recordings are not fetched from
// Tatoeba: a short one is served here in their place. The microphone is
// Chromium's fake one.

const FIRST = 'Wir wissen nicht, was es ist.'
const SECOND = 'Ich bin nicht du.'
const PASSWORD = 'a-long-enough-password'
/** The site on an address without HTTPS, where browsers offer no microphone. */
const PLAIN_HTTP_HOST = 'vashabid.example'

/** Chromium with a fake microphone, whose question is answered for the learner. */
const browserWhere = (answer: 'allowed' | 'denied') => ({
  args: [
    '--use-fake-device-for-media-stream',
    `--use-fake-ui-for-media-stream${answer === 'denied' ? '=deny' : ''}`,
    `--host-resolver-rules=MAP ${PLAIN_HTTP_HOST} 127.0.0.1`,
  ],
})

test.use({ launchOptions: browserWhere('allowed') })

/** A silent recording of this many seconds: 8-bit mono at 8 kHz. */
function silence(seconds: number): Buffer {
  const samples = Math.round(seconds * 8000)
  const header = Buffer.from('524946460000000057415645666d74201000000001000100401f0000401f00000100080064617461' + '00000000', 'hex')
  header.writeUInt32LE(36 + samples, 4)
  header.writeUInt32LE(samples, 40)
  return Buffer.concat([header, Buffer.alloc(samples, 128)])
}

/** Long enough to act while a recording plays, however slowly this test looks. */
const LONG = { seconds: 2 }

/** Serves every recording from here, except those that `fail`. Returns which were asked for. */
async function serveRecordings(page: Page, { fail = [] as string[], seconds = 0.4 } = {}) {
  const asked: string[] = []
  for (const host of ['https://tatoeba.org/**', 'https://upload.wikimedia.org/**']) {
    await page.route(host, (route) => {
      const url = route.request().url()
      asked.push(url)
      if (fail.some((part) => url.endsWith(part))) return route.fulfill({ body: 'Not found', status: 404 })
      return route.fulfill({ body: silence(seconds), contentType: 'audio/wav' })
    })
  }
  return asked
}

/**
 * Notes every step of the session as it comes, and whether the German text
 * shows in it. A step lasts as long as a short recording, so looking for it
 * now and then can miss it.
 */
async function watchSteps(page: Page) {
  await page.addInitScript(() => {
    const steps: string[] = []
    Object.assign(window, { steps })
    new MutationObserver(() => {
      const session = document.querySelector('[data-testid="shadowing-session"]')
      const step = /Sentence \d+ of 10\. Step \d of 4: [^.]+/.exec(session?.querySelector('[role="status"]')?.textContent ?? '')?.[0]
      if (!session || !step) return
      const ended = session.getAttribute('data-phase') === 'done' ? ', done' : ''
      const noted = `${step}${ended}${session.querySelector('p[lang="de"]') ? '' : ', text hidden'}`
      if (steps.at(-1) !== noted) steps.push(noted)
    }).observe(document, { attributes: true, characterData: true, childList: true, subtree: true })
  })
  return () => page.evaluate(() => (window as unknown as { steps: string[] }).steps)
}

/** Notes the page's microphone tracks and object URLs, to see that none is left. */
async function watchRecording(page: Page) {
  await page.addInitScript(() => {
    const watched = { asked: 0, tracks: [] as MediaStreamTrack[], urls: new Set<string>() }
    Object.assign(window, { watched })
    const media = navigator.mediaDevices
    if (media) {
      const getUserMedia = media.getUserMedia.bind(media)
      media.getUserMedia = async (constraints) => {
        watched.asked += 1
        const stream = await getUserMedia(constraints)
        watched.tracks.push(...stream.getTracks())
        return stream
      }
    }
    const { createObjectURL, revokeObjectURL } = URL
    URL.createObjectURL = (object: Blob) => {
      const url = createObjectURL.call(URL, object)
      watched.urls.add(url)
      return url
    }
    URL.revokeObjectURL = (url) => {
      watched.urls.delete(url)
      revokeObjectURL.call(URL, url)
    }
  })
  return () =>
    page.evaluate(() => {
      const { watched } = window as unknown as { watched: { asked: number; tracks: MediaStreamTrack[]; urls: Set<string> } }
      return { asked: watched.asked, live: watched.tracks.filter((track) => track.readyState === 'live').length, urls: watched.urls.size }
    })
}

/** Everything the browser sends, to see that no recording is in it. */
function sentBodies(context: BrowserContext) {
  const bodies: Buffer[] = []
  context.on('request', (request) => {
    const body = request.postDataBuffer()
    if (body) bodies.push(body)
  })
  return bodies
}

async function signUp(page: Page, locale: 'bn' | 'en' = 'en') {
  await page.goto('/en/signup')
  await page.getByRole('textbox', { name: 'Display name' }).fill('Shadowing Learner')
  await page.getByRole('textbox', { name: 'Email' }).fill(`shadowing-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByTestId('signup-submit').click()
  await page.getByTestId('onboarding-submit').click()
  await expect(page).toHaveURL(new RegExp(`/${locale}$`))
}

const session = (page: Page): Locator => page.getByTestId('shadowing-session')
const status = (page: Page): Locator => page.getByTestId('shadowing-status')
const finished = (page: Page) => expect(session(page)).toHaveAttribute('data-phase', 'done', { timeout: 20_000 })
const total = (page: Page): Locator => page.getByTestId('progress-shadowing-total')

async function start(page: Page, path = '/en/shadowing') {
  await page.goto(path)
  await page.getByRole('button', { name: 'Start shadowing' }).click()
}

test('a learner shadows ten sentences by keyboard, rates one, and sees them in their progress', async ({ page }) => {
  test.slow()
  await serveRecordings(page)
  const steps = await watchSteps(page)
  await signUp(page)

  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Shadowing' }).click()
  await expect(page.getByText('10 sentences in this session')).toBeVisible()
  // A key, unlike a click, does not wait for the button.
  await expect(page.getByRole('button', { name: 'Start shadowing' })).toBeEnabled()
  await page.getByRole('button', { name: 'Start shadowing' }).press('Enter')
  await expect(session(page)).toBeFocused()

  // Batch 1's, the comprehensible ones first: new learners have comprehensible input on.
  await finished(page)
  expect(await steps()).toEqual([
    'Sentence 1 of 10. Step 1 of 4: Listen',
    'Sentence 1 of 10. Step 2 of 4: Repeat',
    'Sentence 1 of 10. Step 3 of 4: Speak along',
    'Sentence 1 of 10. Step 4 of 4: Repeat from memory, text hidden',
    'Sentence 1 of 10. Step 4 of 4: Repeat from memory, done',
  ])
  const german = session(page).locator('p[lang="de"]')
  const first = await german.innerText()
  await page.keyboard.press('t')
  await expect(session(page).locator('p[lang="en"]:not([data-testid])')).toBeVisible()
  // The rating names the record the server made of the sentence, never a day.
  const rated = page.waitForResponse((response) => /^\[\{"rating":"hard","record":\d+\}\]$/.test(response.request().postData() ?? ''))
  await page.getByRole('button', { name: 'Hard' }).click()
  expect((await rated).ok()).toBe(true)
  await expect(page.getByRole('button', { name: 'Hard' })).toHaveAttribute('aria-pressed', 'true')

  await page.keyboard.press('n')
  await expect(status(page)).toContainText('Sentence 2 of 10')
  await expect(german).not.toHaveText(first)
  await finished(page)
  await page.keyboard.press('n')
  await expect(status(page)).toContainText('Sentence 3 of 10')
  // Skipped, it does not count.
  await page.keyboard.press('s')
  await expect(status(page)).toContainText('Sentence 4 of 10')
  await finished(page)
  for (let sentence = 5; sentence <= 10; sentence += 1) {
    await page.keyboard.press('n')
    await expect(status(page)).toContainText(`Sentence ${sentence} of 10`)
    await finished(page)
  }
  await page.keyboard.press('n')
  await expect(page.getByRole('heading', { name: 'Session finished' })).toBeFocused()
  await expect(page.getByText('You shadowed 9 of 10 sentences.')).toBeVisible()
  await expect(page.getByTestId('shadowing-unsaved')).toHaveCount(0)

  // Going on brings ten others.
  await page.getByRole('button', { name: 'Shadow more sentences' }).click()
  await expect(status(page)).toContainText('Sentence 1 of 10')
  await expect(german).not.toHaveText(first)
  await finished(page)

  await page.goto('/en/progress')
  await expect(total(page)).toHaveText('10 sentences in the last 30 days')
  await expect(page.getByTestId('progress-streak')).toHaveText('No streak yet')
  await expect(page.getByTestId('progress-reviews-total')).toHaveText('0 reviews in the last 30 days')

  // The next session has sentences that are new to the learner, and the same one twice a day counts once.
  await start(page)
  await expect(status(page)).toContainText('Sentence 1 of 10')
  await expect(german).not.toHaveText(first)
})

test('a learner records an attempt, hears it after the native recording, and it never leaves the page', async ({ context, page }) => {
  test.slow()
  const bodies = sentBodies(context)
  const asked = await serveRecordings(page, LONG)
  const watched = await watchRecording(page)
  await signUp(page)
  await start(page)
  await expect(status(page)).toContainText('Step 2 of 4')
  expect(await watched()).toMatchObject({ asked: 0, live: 0 })

  await page.keyboard.press('m')
  await expect(session(page)).toHaveAttribute('data-phase', 'recording')
  expect(await watched()).toMatchObject({ asked: 1, live: 1 })
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: 'Stop recording' }).click()
  await expect(session(page)).toHaveAttribute('data-phase', 'comparing-native')
  expect(await watched()).toMatchObject({ live: 0, urls: 1 })
  await expect(session(page)).toHaveAttribute('data-phase', 'comparing-attempt')
  await expect(session(page)).toHaveAttribute('data-phase', 'waiting')
  await expect(page.getByTestId('shadowing-notice')).toHaveCount(0)

  // Again, then another attempt, which replaces the first.
  await page.getByRole('button', { name: 'Compare again' }).click()
  await expect(session(page)).toHaveAttribute('data-phase', 'comparing-attempt')
  await page.keyboard.press('m')
  await expect(session(page)).toHaveAttribute('data-phase', 'recording')
  await page.waitForTimeout(300)
  await page.keyboard.press('m')
  await expect(session(page)).toHaveAttribute('data-phase', 'waiting')
  expect(await watched()).toEqual({ asked: 2, live: 0, urls: 1 })

  // On to the end of the sentence; moving on drops the attempt, and stops one under way.
  await page.keyboard.press('n')
  await finished(page)
  await page.keyboard.press('n')
  await expect(status(page)).toContainText('Sentence 2 of 10')
  expect(await watched()).toEqual({ asked: 2, live: 0, urls: 0 })
  await page.keyboard.press('m')
  await expect(session(page)).toHaveAttribute('data-phase', 'recording')
  await page.keyboard.press('s')
  await expect(status(page)).toContainText('Sentence 3 of 10')
  expect(await watched()).toEqual({ asked: 3, live: 0, urls: 0 })

  // Elsewhere on the site, with an attempt under way, the microphone is off.
  await page.keyboard.press('m')
  await expect(session(page)).toHaveAttribute('data-phase', 'recording')
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Batches' }).click()
  await expect(page).toHaveURL(/\/en\/batches$/)
  expect(await watched()).toEqual({ asked: 4, live: 0, urls: 0 })

  // Nothing sent but the forms and the names of sentences; nothing stored.
  const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3])
  expect(bodies.length).toBeGreaterThan(0)
  for (const body of bodies) {
    expect(body.length).toBeLessThan(2000)
    expect(body.includes(webm)).toBe(false)
  }
  expect(bodies.map(String).filter((body) => /^\[\{"rating":null,"ref":"(?:example|reading)-\d+"\}\]$/.test(body))).toHaveLength(1)
  expect(asked.length).toBeGreaterThan(0)
  const stored = await page.evaluate(async () => ({
    caches: await caches.keys(),
    databases: await indexedDB.databases(),
    local: localStorage.length,
    session: Object.keys(sessionStorage).filter((key) => !key.startsWith('__next')),
  }))
  // The installable app (#169) keeps files and pages in a cache and has a database for what could not be sent. A recording
  // that was sent is in neither: the database is empty.
  const outbox = await page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('vashabid-outbox')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const names = [...open.result.objectStoreNames]
          const counts = names.map((name) => open.result.transaction(name).objectStore(name).count())
          Promise.all(counts.map((count) => new Promise<number>((done) => (count.onsuccess = () => done(count.result))))).then((all) => resolve(all.reduce((sum, n) => sum + n, 0)))
        }
      }),
  )
  expect(outbox).toBe(0)
  expect({ ...stored, caches: stored.caches.map((name) => name.replace(/-[0-9a-f]{24}$/, '-marker').replace(/^vashabid-static-.+/, 'vashabid-static')), databases: stored.databases.map(({ name }) => name) }).toEqual({
    caches: ['vashabid-static', 'vashabid-meta-v1', 'vashabid-pages-marker'],
    databases: ['vashabid-outbox'],
    local: 0,
    session: [],
  })
})

test('a learner who refuses the microphone is told so, and the session goes on', async ({ baseURL, playwright }) => {
  const browser = await playwright.chromium.launch(browserWhere('denied'))
  try {
    const page = await browser.newPage({ baseURL })
    await serveRecordings(page, LONG)
    await start(page)
    await expect(status(page)).toContainText('Step 2 of 4')
    await page.getByRole('button', { name: 'Record yourself' }).click()
    await expect(page.getByTestId('shadowing-notice')).toContainText('The microphone is blocked. The session works without one')
    await finished(page)
  } finally {
    await browser.close()
  }
})

test('without a microphone, on a plain http address, the session works and says so when one is asked for', async ({ baseURL, page }) => {
  await serveRecordings(page, LONG)
  const address = new URL('/en/shadowing', baseURL)
  address.hostname = PLAIN_HTTP_HOST
  await start(page, address.href)
  await expect(status(page)).toContainText('Step 2 of 4')
  await page.keyboard.press('m')
  await expect(page.getByTestId('shadowing-notice')).toContainText('No microphone is available here')
  await finished(page)
})

test('a recording that fails is left out with a message, and the session goes on with the next', async ({ page }) => {
  // The first sentence's.
  await serveRecordings(page, { fail: ['/700364'] })
  await start(page)
  await expect(page.getByTestId('shadowing-notice')).toContainText('A recording could not be loaded')
  await expect(status(page)).toContainText('Sentence 2 of 10')
  await expect(session(page).getByText(SECOND)).toBeVisible()
  await finished(page)
})

test('a visitor shadows sentences up to the batch they set; nothing is kept', async ({ context, page }) => {
  const bodies = sentBodies(context)
  await serveRecordings(page)
  await context.addCookies([{ name: 'vashabid_learning_options', url: 'http://localhost', value: '00000.3' }])
  await page.goto('/en/shadowing')
  await expect(page.getByTestId('shadowing-visitor')).toContainText('does not keep which sentences you have shadowed')
  await page.getByRole('button', { name: 'Start shadowing' }).click()

  // Batch 3 first, with its 6 recordings, then the batches before it.
  await finished(page)
  await expect(page.getByRole('group', { name: 'How was it?' })).toHaveCount(0)
  expect(bodies).toEqual([])
})

test('more sentences that arrive after the learner went to another page start nothing there', async ({ page }) => {
  const asked = await serveRecordings(page)
  await start(page)
  for (let sentence = 1; sentence <= 10; sentence += 1) {
    await expect(status(page)).toContainText(`Sentence ${sentence} of 10`)
    await page.keyboard.press('s')
  }
  await expect(page.getByRole('heading', { name: 'Session finished' })).toBeVisible()

  // The server's answer is there, but reaches the page only when the learner is elsewhere.
  let handOver = async () => {}
  const held = new Promise<void>((resolve) => {
    void page.route('**/en/shadowing', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback()
      const response = await route.fetch()
      expect(await response.text()).toContain('tatoeba.org')
      handOver = () => route.fulfill({ response })
      resolve()
    })
  })
  await page.getByRole('button', { name: 'Shadow more sentences' }).click()
  await held
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Batches' }).click()
  await expect(page).toHaveURL(/\/en\/batches$/)
  await expect(session(page)).toHaveCount(0)

  const before = asked.length
  await handOver()
  await page.waitForTimeout(1000)
  expect(asked).toHaveLength(before)
})

test('"Shadow" on a word, a grammar topic and a reading sentence opens the session on that sentence', async ({ page }) => {
  await serveRecordings(page)
  for (const path of ['/en/words/gehen', '/en/grammar/noun-gender', '/en/batches/10/reading']) {
    await page.goto(path)
    const link = page.getByRole('link', { name: /^Shadow “/ }).first()
    const sentence = /“(.+)”$/.exec((await link.getAttribute('aria-label')) ?? '')?.[1] ?? ''
    expect(sentence).not.toBe('')
    await link.click()
    await page.getByRole('button', { name: 'Start shadowing' }).click()
    await expect(session(page).getByText(sentence, { exact: true })).toBeVisible()
    await expect(status(page)).toContainText('Sentence 1 of 10')
  }

  // One that is not there: the usual session.
  await start(page, '/en/shadowing?sentence=example-999999')
  await expect(session(page).getByText(FIRST)).toBeVisible()
})

test('the Bangla page is in Bangla and works alike, with the English translation standing in', async ({ page }) => {
  await serveRecordings(page)
  await page.goto('/bn/shadowing')
  await expect(page.getByRole('heading', { level: 1, name: 'শ্যাডোয়িং' })).toBeVisible()
  await page.getByRole('button', { name: 'শ্যাডোয়িং শুরু করুন' }).click()
  await expect(status(page)).toContainText('১০টির মধ্যে ১ নম্বর বাক্য।')
  await page.getByRole('button', { name: 'অনুবাদ' }).click()
  await expect(session(page).getByText("We don't know what it is.")).toBeVisible()
  await finished(page)
})
