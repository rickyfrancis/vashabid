import { expect, test } from '@playwright/test'

import { accounts, asAdmin, axe, look, overflow, signedIn, themes } from './support/player'

/** The exams hub and the addresses of before (#215), in the browser. */
const base = () => test.info().project.use.baseURL!

test.afterAll(async ({ browser }) => {
  await asAdmin(browser, base, async (request) => {
    for (const id of accounts) await request.delete(`/api/users/${id}`)
  })
})

test('the hub lists the exams of the account, and the header leads there where there is more than one', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { features: ['dtz-b1', 'lid'] })

  await page.goto('/en/words')
  await page.getByTestId('site-header').getByRole('link', { name: 'Exam practice' }).click()
  await expect(page).toHaveURL(/\/en\/exams$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Your exams' })).toBeVisible()
  const main = page.getByRole('main')
  await expect(main.getByRole('link', { name: 'DTZ B1 No date yet' })).toHaveAttribute('href', '/en/exams/dtz-b1')
  await main.getByRole('link', { name: 'Leben in Deutschland No date yet' }).click()
  await expect(page).toHaveURL(/\/en\/exams\/lid$/)
  await page.context().close()
})

test('with one exam the header leads straight to it, and the hub is still there', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { features: ['lid'] })

  await page.goto('/en/words')
  await expect(page.getByTestId('site-header').getByRole('link', { name: 'Exam practice' })).toHaveAttribute('href', '/en/exams/lid')
  expect((await page.goto('/en/exams'))?.status()).toBe(200)
  await expect(page.getByRole('main').getByRole('link')).toHaveCount(1)
  await page.context().close()
})

/** Bookmarks, links in emails already sent and the installed app's kept pages name these. */
test('every old address moves on for good, with its query', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { features: ['dtz-b1', 'lid'] })

  for (const [from, to] of [
    ['/en/exam', '/en/exams/dtz-b1'],
    ['/bn/exam/words?x=1', '/bn/exams/dtz-b1/words?x=1'],
    ['/en/exam/lid/cards', '/en/exams/lid/cards'],
    ['/en/exam/practise/writing/study/how', '/en/exams/dtz-b1/practise/learning/writing/how'],
  ]) {
    const answer = await page.request.get(from, { maxRedirects: 0 })
    expect([answer.status(), answer.headers().location], from).toEqual([308, to])
  }
  await page.goto('/en/exam')
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1$/)
  await page.context().close()
})

/** A tab left open across the deploy reads a redirect as a session that ended: its requests are answered where they are. */
test('a page from before the move still asks the old addresses and gets the answers of the new ones', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { features: ['dtz-b1', 'lid'] })
  const account = accounts.at(-1)!
  await page.goto('/en/exams/dtz-b1')

  const ask = (path: string, type: string | null, body: string | null) =>
    page.evaluate(
      async ([path, type, body]) => {
        const answer = await fetch(path!, { body, headers: type ? { 'Content-Type': type } : {}, method: body === null ? 'GET' : 'POST', redirect: 'manual' })
        return { redirected: answer.type === 'opaqueredirect', said: answer.type === 'opaqueredirect' ? '' : await answer.text(), status: answer.status }
      },
      [path, type, body] as const,
    )

  for (const [old, now, type, body] of [
    ['practise/writing/requests', 'practise/writing/requests', 'application/json', JSON.stringify({ account, task: 1, what: 'read' })],
    ['practise/speaking/recordings?take=a', 'practise/speaking/recordings?take=a', 'application/octet-stream', 'sound'],
    ['practise/writing/photos?letter=1', 'practise/writing/photos?letter=1', 'application/octet-stream', 'picture'],
    // What a script reads.
    ['practise/reading/words/der-mann', 'practise/reading/words/der-mann', null, null],
  ] as const) {
    const there = await ask(`/en/exams/dtz-b1/${now}`, type, body)
    expect(await ask(`/en/exam/${old}`, type, body), old).toEqual(there)
    expect(there.redirected, old).toBe(false)
    expect(there.said, old).toMatch(/^[{[n]/)
  }
  await page.context().close()
})

test('a form posted to an old page, as without scripts, moves to the new address', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { features: ['dtz-b1'] })
  await page.goto('/en/words')

  const posted = page.waitForResponse((response) => response.request().method() === 'POST' && response.url().endsWith('/en/exam/words'))
  await page.evaluate(() => {
    const form = Object.assign(document.createElement('form'), { action: '/en/exam/words', method: 'post' })
    document.body.append(form)
    form.submit()
  })

  expect((await posted).status()).toBe(308)
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1\/words$/)
  await page.context().close()
})

test('a date that is saved shows on the hub, on a way through the app that saw it before', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { features: ['dtz-b1', 'lid'] })
  const toHub = async () => {
    await page.getByTestId('site-header').getByRole('link', { name: 'Exam practice' }).click()
    await expect(page).toHaveURL(/\/en\/exams$/)
  }
  const main = page.getByRole('main')
  const nextYear = `${new Date().getUTCFullYear() + 1}-03-05`
  await page.goto('/en/words')
  await toHub()

  await main.getByRole('link', { name: 'Leben in Deutschland No date yet' }).click()
  await page.getByLabel('Date of your test').fill(nextYear)
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved.')).toBeVisible()
  await page.getByRole('link', { name: 'All of Vashabid' }).click()
  await toHub()
  await expect(main.getByRole('link', { name: /Leben in Deutschland Test on March 5/ })).toBeVisible()

  await main.getByRole('link', { name: 'DTZ B1 No date yet' }).click()
  await page.getByLabel('Exam date').fill(nextYear)
  await page.getByRole('button', { name: 'Save' }).first().click()
  await expect(page.getByText(/days until the exam/)).toBeVisible()
  await page.getByRole('link', { name: 'All of Vashabid' }).click()
  await toHub()
  await expect(main.getByRole('link', { name: /DTZ B1 Exam on March 5/ })).toBeVisible()
  await page.context().close()
})

// An admin is shown the new design, where the themes are.
for (const role of ['admin', 'learner'] as const) {
  test(`the hub fits and has no violation at 360 px in four themes, light and dark (${role})`, async ({ browser }) => {
    test.setTimeout(120_000)
    const page = await signedIn(browser, base, role, { features: ['dtz-b1', 'lid'], viewport: { height: 780, width: 360 } })

    for (const locale of ['en', 'bn']) {
      await page.goto(`/${locale}/exams`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      for (const theme of themes) {
        for (const mode of ['light', 'dark']) {
          await page.emulateMedia({ colorScheme: mode as 'dark' | 'light', reducedMotion: 'reduce' })
          await look(page, theme, mode)
          expect(await axe(page), `${locale} ${theme}/${mode}`).toEqual([])
          expect(await overflow(page), `${locale} ${theme}/${mode}`).toBe(0)
        }
      }
      for (const row of await page.getByRole('main').getByRole('link').all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    }
    await page.context().close()
  })
}
