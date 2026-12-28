import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

/**
 * Bangla and its review (#43): an editor enters and reviews it, an admin
 * publishes, a learner reads it. The word, its example and both accounts are
 * the test's own. The rules are tested over the API
 * (`bangla-review-postgres.test.ts`, `bangla-gate-postgres.test.ts`).
 */
async function signInToAdmin(page: Page, email: string, password: string) {
  await page.goto('/admin/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Login' }).click()
  await expect(page).toHaveURL(/\/admin$/)
}

const translation = 'এটি একটি পরীক্ষার বাক্য।'

test('an editor enters and reviews Bangla for an example, and a learner reads it', async ({ browser, page }) => {
  test.setTimeout(150_000)
  const run = Date.now()
  const password = 'a-long-enough-password'
  const editor = `bangla-editor-${run}@example.com`
  const learner = `bangla-learner-${run}@example.com`
  const lemma = `Banglaprobe${run}`
  const sentence = `Das ist der Satz ${run}.`

  const admin = await (await browser.newContext()).newPage()
  await signInToAdmin(admin, 'admin@vashabid.local', 'change-me-in-development')
  const made: [string, number][] = []
  const make = async (collection: string, data: object) => {
    const response = await admin.request.post(`/api/${collection}`, { data })
    expect(response.status(), collection).toBe(201)
    const { doc } = await response.json()
    made.unshift([collection, doc.id])
    return doc as { id: number; slug: string }
  }

  try {
    const account = { accountStatus: 'active', password, supportMode: 'en', uiLocale: 'en' }
    await make('users', { ...account, displayName: 'Bangla editor', email: editor, role: 'editor' })
    await make('users', { ...account, displayName: 'Bangla learner', email: learner, role: 'learner' })
    const word = await make('words', {
      _status: 'published',
      cefrLevel: 'A1',
      english: { meanings: [{ meaning: 'probe' }] },
      headword: `die ${lemma}`,
      lemma,
      slug: lemma.toLowerCase(),
      wordType: 'noun',
    })
    const example = await make('examples', {
      _status: 'published',
      english: { translation: 'This is a test sentence.' },
      germanSentence: sentence,
      kind: 'learner-sentence',
      order: 0,
      word: word.id,
    })

    await signInToAdmin(page, editor, password)
    await page.goto(`/admin/collections/examples/${example.id}`)
    await page.locator('#field-bangla__translation').fill(translation)
    await page.getByRole('checkbox', { name: 'Bangla reviewed' }).check()
    await page.getByRole('button', { name: 'Save Draft' }).click()
    await expect(page.getByText('Draft saved successfully.').first()).toBeVisible()
    await expect(page.locator('#field-review__banglaStatus')).toContainText('Reviewed')

    // A draft: the learner still reads English until it is published.
    const reader = await (await browser.newContext()).newPage()
    expect((await reader.request.post('/api/users/login', { data: { email: learner, password } })).ok()).toBe(true)
    await reader.goto(`/en/words/${word.slug}`)
    const examples = reader.getByRole('region', { name: 'German examples' })
    await expect(examples).toContainText('This is a test sentence.')

    // The editor's page is still open, and may hold the document's lock: the admin then takes it over.
    const takeOver = admin.getByRole('button', { name: 'Take over' })
    await admin.addLocatorHandler(takeOver, () => takeOver.click())
    await admin.goto(`/admin/collections/examples/${example.id}`)
    await admin.getByRole('button', { name: 'Publish changes' }).click()
    await expect(admin.getByText(/successfully/i).first()).toBeVisible()

    // The list filtered as the filter builder sends it: by the status, and with the batch in rank order. Only the
    // import gives a word a batch, so the second filter reads the seed's.
    const rows = admin.locator('table tbody tr')
    await admin.goto(`/admin/collections/examples?where[and][0][word][equals]=${word.id}&where[and][1][review.banglaStatus][equals]=reviewed`)
    await expect(rows).toHaveCount(1)
    await expect(rows).toContainText(sentence)
    await admin.goto('/admin/collections/examples?where[and][0][word.batch][equals]=1&where[and][1][review.banglaStatus][equals]=missing&sort=rank')
    await expect(rows.first()).toContainText('Missing')
    await admin.getByRole('button', { name: 'Filters' }).click()
    await expect(admin.locator('.condition__field')).toContainText(['Batch', 'Review status > Bangla status'])

    // An English reader's page carries no Bangla; switching to Bangla fetches it.
    await reader.reload()
    await expect(examples).toContainText('This is a test sentence.')
    expect(await reader.content()).not.toContain(translation)
    await reader.getByRole('banner').locator('fieldset').getByText('বাংলা', { exact: true }).click()
    await expect(examples.getByText(translation)).toBeVisible()
    await expect(examples.getByText(translation)).toHaveAttribute('lang', 'bn')
    await expect(examples.getByText('This is a test sentence.')).toHaveCount(0)

    // A narrow phone: nothing overflows, and nothing for axe to report.
    await reader.setViewportSize({ height: 800, width: 360 })
    await reader.reload()
    await expect(examples.getByText(translation)).toBeVisible()
    expect(await reader.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
    // The faint number of each example card is decoration (`aria-hidden`), as it was before Bangla.
    const { violations } = await new AxeBuilder({ page: reader }).exclude('li span[aria-hidden="true"]').analyze()
    expect(violations.map(({ id, nodes }) => `${id} ${nodes[0]?.target}`)).toEqual([])
  } finally {
    for (const [collection, id] of made) await admin.request.delete(`/api/${collection}/${id}`)
  }
})
