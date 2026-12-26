import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test'

// Comprehensible input (#38) on the seed fixture: batch 1's 100 words, die
// Frau (batch 2), das Mädchen, der Moment and anfangen (batch 3) and a few
// more. A visitor's known words are batches 1 to their current batch; tokens
// that link to no fixture word are unknown.

const PASSWORD = 'a-long-enough-password'

/** The learning options cookie (#35): one digit per option, then the current batch. */
async function visitorWith(context: BrowserContext, options: string, batch: number) {
  await context.addCookies([{ name: 'vashabid_learning_options', url: 'http://localhost', value: `${options}.${batch}` }])
}

const COMPREHENSIBLE_ON = '01000'
/** Every option but comprehensible input (hiding words off, so nothing is left out). */
const COMPREHENSIBLE_OFF = '10110'

// The page's reading sentences (#228) have badges and marks of their own, in an order of their own.
function examplesSection(page: Page): Locator {
  return page.getByRole('region', { name: 'German examples' })
}

function examples(page: Page): Locator {
  return examplesSection(page).getByRole('listitem')
}

/** A news sentence by its start (marks add their labels to the text). */
function newsSentence(page: Page, start: RegExp): Locator {
  return page
    .getByRole('region', { name: 'Seen in the news' })
    .getByRole('listitem')
    .filter({ has: page.locator('p[lang="de"]', { hasText: start }) })
}

/** Each example's badge: "Comprehensible" or "N unknown words". */
async function badges(page: Page): Promise<string[]> {
  return examples(page).getByTestId('comprehension').allTextContents()
}

/** A news sentence of der Mann's: Frau is batch 2. */
const WOMAN = /^Ist sie ein Mann/

test('a visitor with current batch 3 sees a batch-1 word’s comprehensible examples first, unknown words marked', async ({
  context,
  page,
}) => {
  await visitorWith(context, COMPREHENSIBLE_ON, 3)
  await page.goto('/en/words/der-mann')

  await expect(examplesSection(page).getByTestId('comprehensible-input-note')).toBeVisible()
  const shown = await badges(page)
  expect(shown.length).toBeGreaterThan(1)
  // Comprehensible ones first, then by unknown words.
  const unknown = shown.map((badge) => (badge === 'Comprehensible' ? 0 : Number(/^(\d+) unknown words?$/.exec(badge)?.[1])))
  expect(unknown.every((count) => Number.isInteger(count))).toBe(true)
  expect(unknown).toEqual([...unknown].sort((a, b) => a - b))
  expect(shown[0]).toBe('Comprehensible')

  // Frau is batch 2: within batches 1–3, so this news sentence is comprehensible.
  const woman = newsSentence(page, WOMAN)
  await expect(woman.getByTestId('comprehension')).toHaveText('Comprehensible')
  await expect(woman.locator('[data-mark="new-word"]')).toHaveText(/^Mann/)
  await expect(woman.locator('[data-mark="unknown"]')).toHaveCount(0)

  // An unknown word is underlined and said in words, not only in colour.
  const marked = examplesSection(page).locator('[data-mark="unknown"]').first()
  await expect(marked).toBeVisible()
  await expect(marked).toContainText('(unknown word)')
  await expect(marked).toHaveCSS('text-decoration-style', 'dotted')
})

test('the same visitor at current batch 1 sees that sentence with Frau marked unknown', async ({ context, page }) => {
  await visitorWith(context, COMPREHENSIBLE_ON, 1)
  await page.goto('/en/words/der-mann')

  const woman = newsSentence(page, WOMAN)
  await expect(woman.getByTestId('comprehension')).toHaveText('1 unknown word')
  await expect(woman.locator('[data-mark="unknown"]')).toHaveText(/^Frau/)
  await expect(woman.getByRole('link', { name: /^Frau ?\(unknown word\)$/ })).toHaveAttribute('href', '/en/words/die-frau')
})

test('with comprehensible input off, examples are in Wörter’s order without marks, the HTML as for no options at all', async ({
  browser,
  page,
  request,
}) => {
  const word = (await (await request.get('/api/words?where[slug][equals]=der-mann&depth=0')).json()) as { docs: { id: number }[] }
  const stored = (await (
    await request.get(
      `/api/examples?where[word][equals]=${word.docs[0].id}&where[kind][not_equals]=news-sentence&sort=order&depth=0&limit=100`,
    )
  ).json()) as { docs: { germanSentence: string }[] }

  await page.context().addCookies([
    { name: 'vashabid_learning_options', url: 'http://localhost', value: `${COMPREHENSIBLE_OFF}.3` },
  ])
  await page.goto('/en/words/der-mann')
  const section = page.getByRole('region', { name: 'German examples' })
  await expect(section.locator('p[lang="de"]')).toHaveText(stored.docs.map((entry) => entry.germanSentence.trim()))
  await expect(page.locator('[data-mark]')).toHaveCount(0)
  await expect(page.getByTestId('comprehension')).toHaveCount(0)
  await expect(page.getByTestId('comprehensible-input-note')).toHaveCount(0)

  // A browser with no learning options at all: the plain view, the same HTML.
  const plain = await browser.newPage()
  await plain.goto('/en/words/der-mann')
  const html = (target: Page) =>
    target.getByRole('region', { name: 'German examples' }).evaluate((element) =>
      // React's generated ids differ between renders; everything else must match.
      element.outerHTML.replace(/_r_[0-9a-z]+_/g, 'id'),
    )
  expect(await html(page)).toBe(await html(plain))
  await plain.close()
})

function uniqueEmail(label: string) {
  return `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`
}

/** Signs up and takes onboarding's recommended learning options (comprehensible input among them). */
async function signUpAndOnboard(page: Page, label: string) {
  await page.goto('/en/signup')
  await page.getByRole('textbox', { name: 'Display name' }).fill('Reading Learner')
  await page.getByRole('textbox', { name: 'Email' }).fill(uniqueEmail(label))
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByTestId('signup-submit').click()
  await expect(page.getByTestId('onboarding-form')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: /Comprehensible input/ })).toBeChecked()
  await page.getByTestId('onboarding-submit').click()
  await expect(page).toHaveURL(/\/en$/)
}

test('a learner marks a reading sentence read; after a reload it is still read, and counted once', async ({ page }) => {
  await signUpAndOnboard(page, 'read-marks')
  await page.goto('/en/batches/1/reading')

  await expect(page.getByTestId('reading-read-count')).toHaveText('0 of 100 sentences read')
  const first = page.getByTestId('reading-sentences').getByRole('listitem').first()
  const id = await first.getAttribute('data-reading-sentence')
  const toggle = first.getByRole('button', { name: 'Read' })
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')

  // A double click sends the form once more at most: still one mark.
  await toggle.dblclick()
  const sentence = page.locator(`[data-reading-sentence="${id}"]`)
  await expect(sentence.getByRole('button', { name: 'Read' })).toHaveAttribute('aria-pressed', 'true')

  await page.reload()
  await expect(page.getByTestId('reading-read-count')).toHaveText('1 of 100 sentences read')
  await expect(sentence.getByRole('button', { name: 'Read' })).toHaveAttribute('aria-pressed', 'true')
  const marks = (await (await page.request.get(`/api/read-marks?where[sentence][equals]=${id}&depth=0`)).json()) as {
    totalDocs: number
  }
  expect(marks.totalDocs).toBe(1)

  // A learner cannot write marks through the API, only through the page.
  expect((await page.request.post('/api/read-marks', { data: { sentence: Number(id) } })).status()).toBe(403)

  // Unread again.
  await sentence.getByRole('button', { name: 'Read' }).click()
  await expect(sentence.getByRole('button', { name: 'Read' })).toHaveAttribute('aria-pressed', 'false')
  await page.reload()
  await expect(page.getByTestId('reading-read-count')).toHaveText('0 of 100 sentences read')
})

test('a visitor on a reading page is asked to sign in instead of marking sentences', async ({ page }) => {
  await page.goto('/en/batches/1/reading')

  await expect(page.getByTestId('reading-sign-in')).toContainText('Sign in to mark sentences as read')
  await expect(page.getByRole('button', { name: 'Read' })).toHaveCount(0)
})

test('an editor deletes a reading sentence a learner marked read: the sentence and its mark go', async ({
  page,
  playwright,
}) => {
  const admin = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL })
  const login = await admin.post('/api/users/login', {
    data: { email: 'admin@vashabid.local', password: 'change-me-in-development' },
  })
  expect(login.ok()).toBe(true)
  // Its own batch, so no other test's reading page changes.
  const created = await admin.post('/api/reading-pool?depth=0', {
    data: { _status: 'published', batch: 99, germanSentence: 'Ich lese.', kind: 'learner-sentence', order: 0 },
  })
  expect(created.ok()).toBe(true)
  const { doc } = (await created.json()) as { doc: { id: number } }

  await signUpAndOnboard(page, 'read-mark-delete')
  await page.goto('/en/batches/99/reading')
  const sentence = page.locator(`[data-reading-sentence="${doc.id}"]`)
  await sentence.getByRole('button', { name: 'Read' }).click()
  await expect(sentence.getByRole('button', { name: 'Read' })).toHaveAttribute('aria-pressed', 'true')

  const deleted = await admin.delete(`/api/reading-pool/${doc.id}`)
  expect(deleted.status()).toBe(200)
  const marks = (await (await admin.get(`/api/read-marks?where[sentence][equals]=${doc.id}&depth=0`)).json()) as {
    totalDocs: number
  }
  expect(marks.totalDocs).toBe(0)
  await admin.dispose()
})
