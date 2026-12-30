import { expect, test, type Page } from '@playwright/test'

import type { CheckView } from '../../src/features/exam-area/study/check/types'
import { accounts, asAdmin, axe, look, overflow, signedIn, themes } from './support/player'

/**
 * A letter written in the Write mode of a study letter and checked by AI (#264), on a narrow phone. The browser runs have
 * no AI, so the answers of the server are made up here; `check-postgres.test.ts` has the real ones.
 */
const base = () => process.env.PLAYWRIGHT_TEST_BASE_URL ?? `http://localhost:${process.env.PORT ?? 3103}`
const address = '/en/exams/dtz-b1/practise/learning/writing/letters/beispiel-heizung'
const text = `Sehr geehrte Damen und Herren,

meine Heizung ist kaput seit eine Woche. Mein Sohn friert, weil es ist kalt. Ich habe mit dem Nachbar gesprochen. Bitte reparieren Sie die Heizung bis Freitag. Ich bin am Montag zu Hause.

Mit freundlichen Grüßen
Ada`
const why = { english: 'After "weil" the verb goes to the end of the clause.', german: 'Nach „weil“ steht das Verb am Ende.' }
const criterion = (name: string) => ({ criterion: name, level: 'B1', points: 4, quotes: ['meine Heizung ist kaput'], reason: why })
const attempt = (id: number, points: number): CheckView['attempts'][number] => ({
  failure: null,
  grade: {
    corrections: [
      { better: 'seit einer Woche kaputt', importance: 'medium', quote: 'kaput seit eine Woche', why },
      { better: 'weil es kalt ist', importance: 'high', quote: 'weil es ist kalt', why },
      { better: 'dem Nachbarn', importance: 'low', quote: 'dem Nachbar', why },
    ],
    criteria: ['task', 'communication', 'correctness', 'vocabulary'].map(criterion),
    good: why,
    level: points >= 15 ? 'B1' : 'A2',
    max: 20,
    next: why,
    points,
    zero: null,
  } as CheckView['attempts'][number]['grade'],
  id,
  sentAt: Date.UTC(2026, 11, 30, 9, id),
  state: 'done',
  text,
})

test.afterAll(async ({ browser }) => {
  await asAdmin(browser, base, async (request) => {
    for (const id of accounts) await request.delete(`/api/users/${id}`)
  })
})

/** Plays the server: agreed, one letter checked before; the next one is there when it is asked for a second time. */
async function withChecks(page: Page) {
  const attempts = [attempt(1, 12)]
  const sent: { text: string; what: string }[] = []
  await page.route('**/learning/writing/requests', async (route) => {
    const asked = route.request().postDataJSON() as { text: string; what: string }
    sent.push(asked)
    if (asked.what === 'check') attempts.unshift({ ...attempt(2, 16), grade: null, state: 'waiting', text: asked.text })
    else if (attempts[0].state === 'waiting') attempts[0] = attempt(2, 16)
    const view: CheckView = { attempts, offer: { kind: 'agreed', provider: 'anthropic' } }
    await route.fulfill({ json: asked.what === 'check' ? { kind: 'sent', view } : view })
  })
  return sent
}

test('without AI the Write mode says that a letter cannot be checked', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner', { features: ['dtz-b1'], viewport: { height: 740, width: 360 } })
  await page.goto(address)
  await page.getByRole('radio', { name: 'Write', exact: true }).check()
  await expect(page.getByText(/AI is not available for your account/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Check my letter' })).toHaveCount(0)
  await page.context().close()
})

test('a letter is checked, its mistakes are marked and explained, and it is written again', async ({ browser }) => {
  test.slow()
  const page = await signedIn(browser, base, 'learner', { serviceWorkers: 'block', viewport: { height: 740, width: 360 } })
  const sent = await withChecks(page)
  await page.goto(address)
  await page.getByRole('radio', { name: 'Write', exact: true }).check()
  const box = page.getByRole('textbox', { name: 'Your letter' })
  await box.fill(text)
  await page.getByRole('button', { name: 'Check my letter' }).click()
  await expect(page.getByText('Your letter is being checked', { exact: true })).toBeVisible()
  const result = page.getByRole('region', { name: 'Your letter reaches B1' })
  await expect(result.getByRole('heading', { name: 'Your letter reaches B1' })).toBeFocused({ timeout: 15_000 })
  expect(sent.filter(({ what }) => what === 'check').map((request) => request.text)).toEqual([text])
  await expect(result).toContainText('16 of 20 points')
  await expect(result).toContainText('4 points more than the time before.')

  await expect(result.locator('mark')).toHaveCount(3)
  await result.getByRole('link', { name: 'Go to mistake 2' }).click()
  await expect(result.getByRole('list', { name: '3 mistakes, explained' }).getByRole('listitem').nth(1)).toBeInViewport()
  await result.getByText('How the points come about').click()
  await page.getByText(/12 of 20 points/).click()

  for (const theme of themes) {
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await look(page, theme, scheme)
      // A bar that stays on the screen would cover what lies behind it.
      await page.evaluate(() => document.adoptedStyleSheets[0].insertRule('.ds-tabbar, .ds-topbar, .ds-public-header, nav.sticky, header.sticky { position: static !important }'))
      expect(await overflow(page), `${theme} ${scheme}: wider than the screen`).toBe(0)
      expect((await axe(page)).map(({ id, nodes }) => `${id} ${nodes.map(({ target }) => target.join(' ')).slice(0, 2).join(', ')}`), `${theme} ${scheme}`).toEqual([])
      if (process.env.SHOTS) await result.screenshot({ path: `${process.env.SHOTS}/${theme}-${scheme}.png` })
    }
  }

  await result.getByRole('radio', { name: 'Corrected' }).check()
  await expect(result.locator('ins').first()).toHaveText('seit einer Woche kaputt')
  await expect(result.locator('mark')).toHaveCount(0)

  await result.getByRole('button', { name: 'Write it again from the start' }).click()
  await expect(box).toBeFocused()
  await expect(box).toHaveValue('')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(box).toHaveValue(text)
  await page.context().close()
})
