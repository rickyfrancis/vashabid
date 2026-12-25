import { readFileSync, writeFileSync } from 'node:fs'
import { createServer, request as ask } from 'node:http'

import { expect, test, type Browser, type Page } from '@playwright/test'

import { hasBuild, startApp } from './support/app-server'
import { grants } from './support/grants'

/** The installable app (#169) on a narrow phone, against the production build: the manifest, the offline pages, the outbox. */
test.use({ viewport: { height: 740, width: 360 } })
test.skip(!hasBuild, 'needs the production build')

const password = 'a-long-enough-password'
const written = 'Sehr geehrte Frau Lorenz,\n\nleider ich kann nächste Woche nicht kommen, weil ich bin krank.\n\nMit freundlichen Grüßen\nAda'

let app: Awaited<ReturnType<typeof startApp>>
let baseURL: string

test.beforeAll(async () => {
  app = await startApp({ MEMBERS_ONLY: 'true' })
  baseURL = `http://localhost:${app.port}`
})
test.afterAll(() => app?.stop())

async function account(browser: Browser, features: string[] = ['dtz-b1', 'lid']) {
  const email = `app-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  const context = await browser.newContext({ baseURL })
  try {
    const signedIn = await context.request.post('/api/users/login', { data: { email: 'admin@vashabid.local', password: 'change-me-in-development' } })
    expect(signedIn.ok()).toBe(true)
    const created = await context.request.post('/api/users', {
      data: { accountStatus: 'active', displayName: 'App learner', email, ...grants(features), password, role: 'learner', supportMode: 'en', uiLocale: 'en' },
    })
    expect(created.status()).toBe(201)
    await context.request.patch(`/api/users/${(await created.json()).doc.id}`, { data: { password } })
  } finally {
    await context.close()
  }
  return email
}

async function signIn(page: Page, email: string) {
  await page.goto('/en/login')
  await page.locator('input[name=email]').fill(email)
  await page.locator('input[name=password]').fill(password)
  await page.getByTestId('login-submit').click()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1$/)
}

/**
 * The sign-out of the page's header, up to the press that signs out. With the new frame (#172) it is in the account
 * sheet, which leads to the sign-out page (#184); whether that is on is the database's, which other specs switch, and
 * the site keeps the answer for a minute.
 */
async function openSignOut(page: Page) {
  await expect(page.getByTestId('logout').or(page.getByRole('button', { name: /Account and settings/ })).first()).toBeVisible()
  if (await page.getByTestId('logout').isVisible()) return page.getByTestId('logout')
  await page.getByRole('button', { name: /Account and settings/ }).first().click()
  await page.getByTestId('logout').click()
  await expect(page.getByTestId('sign-out-confirm')).toBeVisible()
  return page.getByTestId('sign-out-confirm')
}

async function signOut(page: Page) {
  await (await openSignOut(page)).click()
}

/** Whether the worker keeps this page for the account that is signed in. */
const isKept = (page: Page, pathname: string) =>
  page.evaluate(async (wanted) => {
    for (const name of (await caches.keys()).filter((key) => key.startsWith('vashabid-pages-'))) {
      if (await (await caches.open(name)).match(wanted)) return true
    }
    return false
  }, pathname)

const hasPages = (page: Page) =>
  page.evaluate(async () => {
    let held = 0
    for (const name of (await caches.keys()).filter((key) => key.startsWith('vashabid-pages-'))) held += (await (await caches.open(name)).keys()).length
    return held
  })

async function controlled(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready)
  // The worker takes control of the page that registered it.
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
}

async function fitsTheScreen(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
}

test('is installable: a manifest with icons that load, the tags of Apple, a worker that controls the page', async ({ page, request }) => {
  const manifest = await (await request.get(`${baseURL}/manifest.webmanifest`)).json()
  expect(manifest).toMatchObject({ display: 'standalone', id: '/', name: 'Vashabid', scope: '/', start_url: '/start' })
  expect(manifest.shortcuts.map((shortcut: { name: string }) => shortcut.name)).toEqual(['Today', 'Practise'])
  for (const { src } of manifest.icons) expect((await request.get(`${baseURL}${src}`)).status(), src).toBe(200)
  const worker = await request.get(`${baseURL}/sw.js`)
  expect(worker.status()).toBe(200)
  expect(worker.headers()['content-type']).toMatch(/javascript/)

  const problems: string[] = []
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()))
  await page.goto(`${baseURL}/en/login`)
  await expect(page.locator('link[rel=manifest]')).toHaveAttribute('href', '/manifest.webmanifest')
  await expect(page.locator('link[rel=apple-touch-icon]')).toHaveAttribute('href', '/icons/apple-touch-icon.png')
  await expect(page.locator('meta[name=viewport]')).toHaveAttribute('content', /viewport-fit=cover/)
  await expect(page.locator('meta[name=apple-mobile-web-app-capable], meta[name=mobile-web-app-capable]').first()).toHaveAttribute('content', 'yes')
  await controlled(page)
  // What Chrome itself holds against installing it (Lighthouse no longer has a check of its own for this).
  const chrome = await page.context().newCDPSession(page)
  const { installabilityErrors } = await chrome.send('Page.getInstallabilityErrors')
  // A test's browser context is always private, which Chrome counts too.
  expect(installabilityErrors.map(({ errorId }) => errorId).filter((id) => id !== 'in-incognito')).toEqual([])
  expect(problems.filter((problem) => /Content Security Policy|service worker|manifest/i.test(problem))).toEqual([])
})

test('offline: the shell opens, a page visited before reads, another shows the offline page, and the banner comes and goes', async ({ browser }) => {
  const context = await browser.newContext({ baseURL })
  const page = await context.newPage()
  await signIn(page, await account(browser))
  await controlled(page)
  await page.goto('/en/progress')
  await expect.poll(() => isKept(page, '/en/progress')).toBe(true)
  await expect(page.getByRole('status').filter({ hasText: 'You are offline' })).toHaveCount(0)

  await context.setOffline(true)
  await page.goto('/en/progress')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: 'You are offline' })).toBeVisible()
  await fitsTheScreen(page)

  await page.goto('/en/grammar')
  await expect(page.getByRole('heading', { name: 'You are offline' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Go to the start page' })).toBeVisible()
  await fitsTheScreen(page)
  await page.goto('/bn/grammar')
  await expect(page.getByRole('heading', { name: 'আপনি অফলাইনে আছেন' })).toBeVisible()

  await page.goto('/en/progress')
  await context.setOffline(false)
  await expect(page.getByRole('status').filter({ hasText: 'You are offline' })).toHaveCount(0)
  await context.close()
})

async function startLetter(page: Page) {
  await page.goto('/en/exams/dtz-b1/practise')
  await page.getByRole('link', { name: 'Start: Schreiben' }).click()
  await page.getByRole('button', { name: 'Plan and write' }).click()
  await expect(page.getByRole('textbox', { name: 'Your letter' })).toBeEditable()
}

test('a letter typed offline survives a reload while offline and is sent when the connection is back', async ({ browser }) => {
  test.setTimeout(90_000)
  const context = await browser.newContext({ baseURL })
  const page = await context.newPage()
  await signIn(page, await account(browser))
  await controlled(page)
  await startLetter(page)
  // The page as it is now, with the draft, is what the worker keeps.
  await page.reload()
  const address = new URL(page.url()).pathname
  await expect(page.getByRole('textbox', { name: 'Your letter' })).toBeEditable()
  await expect.poll(() => isKept(page, address)).toBe(true)

  await context.setOffline(true)
  await page.getByRole('textbox', { name: 'Your letter' }).fill(written)
  await expect(page.getByText(/stays in this browser|saved|Saved/i).first()).toBeVisible()

  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Your letter' })).toHaveValue(written)
  await expect(page.getByRole('status').filter({ hasText: 'You are offline' })).toBeVisible()

  await context.setOffline(false)
  await expect(page.getByText('Saved.')).toBeVisible({ timeout: 30_000 })
  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Your letter' })).toHaveValue(written)
  await context.close()
})

test('after sign-out nothing of the account is read from the cache, also not by the next account', async ({ browser }) => {
  const context = await browser.newContext({ baseURL })
  const page = await context.newPage()
  const first = await account(browser)
  await signIn(page, first)
  await controlled(page)
  await page.goto('/en/progress')
  await expect.poll(() => isKept(page, '/en/progress')).toBe(true)

  await signOut(page)
  await expect(page).toHaveURL(/\/en\/login/)
  await expect.poll(() => hasPages(page)).toBe(0)
  await context.setOffline(true)
  await page.goto('/en/progress')
  await expect(page.getByRole('heading', { name: 'You are offline' })).toBeVisible()
  await context.setOffline(false)

  // Another account on the same browser.
  await signIn(page, await account(browser))
  await context.setOffline(true)
  await page.goto('/en/progress')
  await expect(page.getByRole('heading', { name: 'You are offline' })).toBeVisible()
  await context.close()
})

/** A new version of the worker: the file the server serves changes (and is put back after the test). */
async function newVersion(page: Page) {
  const file = 'public/sw.js'
  const original = readFileSync(file, 'utf8')
  writeFileSync(file, `${original}\n// a newer version\n`)
  try {
    await page.evaluate(async () => void (await (await navigator.serviceWorker.ready).update()))
    await expect(page.getByText('New version ready')).toBeVisible({ timeout: 20_000 })
  } finally {
    writeFileSync(file, original)
  }
}

test('a new version shows its notice, and activates without losing typed text', async ({ browser }) => {
  test.setTimeout(90_000)
  const context = await browser.newContext({ baseURL })
  const page = await context.newPage()
  await signIn(page, await account(browser))
  await controlled(page)
  await startLetter(page)
  const box = page.getByRole('textbox', { name: 'Your letter' })
  await box.fill(written)
  await newVersion(page)
  await page.getByRole('button', { name: 'Update' }).click()
  await expect(page.getByText('New version ready')).toHaveCount(0)
  await expect(box).toHaveValue(written)
  await expect(page.getByText('Saved.')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Your letter' })).toHaveValue(written)
  await context.close()
})

test('launched as installed: opens at Today, and offline too once Today was seen', async ({ browser }) => {
  const context = await browser.newContext({ baseURL })
  const page = await context.newPage()
  await signIn(page, await account(browser))
  await controlled(page)
  await page.reload()
  await expect.poll(() => isKept(page, '/en/exams/dtz-b1')).toBe(true)

  await page.goto('/start')
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1$/)
  await context.setOffline(true)
  await page.goto('/start')
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1$/)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'You are offline' })).toHaveCount(0)
  await context.close()
})

test('offline the app opens at the start page, not at the exam visited last (#213)', async ({ browser }) => {
  const context = await browser.newContext({ baseURL })
  const page = await context.newPage()
  await signIn(page, await account(browser))
  await controlled(page)
  await page.reload()
  await expect.poll(() => isKept(page, '/en/exams/dtz-b1')).toBe(true)
  await page.goto('/en/exams/lid')
  await expect.poll(() => isKept(page, '/en/exams/lid')).toBe(true)

  await context.setOffline(true)
  await page.goto('/start')

  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1$/)
  await expect(page.getByRole('heading', { name: 'You are offline' })).toHaveCount(0)
  await context.close()
})

/** The app behind a door that can stop answering: a connection that is there but leads nowhere. */
async function behindADoor() {
  const held: (() => void)[] = []
  const state = { isStuck: false }
  const door = createServer((incoming, outgoing) => {
    const pass = () => {
      const onward = ask({ headers: incoming.headers, method: incoming.method, path: incoming.url, port: app.port }, (answer) => {
        outgoing.writeHead(answer.statusCode ?? 502, answer.headers)
        answer.pipe(outgoing)
      })
      onward.on('error', () => outgoing.destroy())
      incoming.pipe(onward)
    }
    if (state.isStuck) held.push(pass)
    else pass()
  })
  await new Promise<void>((resolve) => door.listen(0, resolve))
  const { port } = door.address() as { port: number }
  return {
    close: () => {
      door.closeAllConnections()
      door.close()
    },
    state,
    url: `http://localhost:${port}`,
  }
}

test('on a connection that does not answer, a page visited before shows after a few seconds', async ({ browser }) => {
  const door = await behindADoor()
  const context = await browser.newContext({ baseURL: door.url })
  try {
    const page = await context.newPage()
    await signIn(page, await account(browser))
    await controlled(page)
    await page.goto('/en/progress')
    await expect.poll(() => isKept(page, '/en/progress')).toBe(true)

    door.state.isStuck = true
    await page.goto('/en/progress', { timeout: 15_000, waitUntil: 'commit' })
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  } finally {
    await context.close()
    door.close()
  }
})

test('a letter typed offline reaches the server though its page is closed before the connection is back', async ({ browser }) => {
  test.setTimeout(90_000)
  const email = await account(browser)
  const context = await browser.newContext({ baseURL })
  const page = await context.newPage()
  await signIn(page, email)
  await controlled(page)
  await startLetter(page)
  const address = new URL(page.url()).pathname
  const progress = await context.newPage()
  await progress.goto('/en/progress')

  await context.setOffline(true)
  await page.getByRole('textbox', { name: 'Your letter' }).fill(written)
  await expect(page.getByText("Saved on this device, sends when you're online")).toBeVisible({ timeout: 20_000 })
  await page.close()
  await context.setOffline(false)

  const elsewhere = await browser.newContext({ baseURL })
  const other = await elsewhere.newPage()
  await signIn(other, email)
  await expect
    .poll(
      async () => {
        await other.goto(address)
        await expect(other.getByRole('textbox', { name: 'Your letter' })).toBeEditable()
        return other.getByRole('textbox', { name: 'Your letter' }).inputValue()
      },
      { timeout: 45_000 },
    )
    .toBe(written)
  await elsewhere.close()
  await context.close()
})

test('signing out with an unsent letter warns, keeps it while the sign-out can not reach the server, then deletes it', async ({ browser }) => {
  test.setTimeout(90_000)
  const context = await browser.newContext({ baseURL })
  const page = await context.newPage()
  await signIn(page, await account(browser))
  await controlled(page)
  await startLetter(page)
  const leaving = await context.newPage()
  // A page with today's header, which has the account menu; the exam frame of the writing page has none.
  await leaving.goto('/en/progress')
  await expect(leaving.getByRole('heading', { level: 1 })).toBeVisible()
  const unsent = () => leaving.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('vashabid-letter-')).length)

  // Opened while online: the sign-out page of the frame is not one kept for later.
  const confirm = await openSignOut(leaving)
  await context.setOffline(true)
  await page.getByRole('textbox', { name: 'Your letter' }).fill(written)
  await expect.poll(unsent).toBe(1)
  await page.close()
  await confirm.click()
  await expect(leaving.getByText('1 letter has not been sent yet and will be deleted.')).toBeVisible()
  await leaving.getByRole('button', { name: 'Sign out anyway' }).click()
  await expect(leaving.getByText('This needs an internet connection.')).toBeVisible()
  expect(await unsent()).toBe(1)

  await context.setOffline(false)
  await leaving.getByRole('button', { name: 'Sign out anyway' }).click()
  await expect(leaving).toHaveURL(/\/en\/login/)
  await expect.poll(unsent).toBe(0)
  await context.close()
})
