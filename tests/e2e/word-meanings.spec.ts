import { expect, test, type APIRequestContext } from '@playwright/test'

// machen and tun are seed fixture words (batch 1 of Wörter) with their
// meanings and synonyms.

test("the word page lists the meanings in Wörter's order, each with its usage labels", async ({
  page,
}) => {
  await page.goto('/en/words/machen')

  const meanings = page
    .getByRole('list', { name: 'Dictionary meanings' })
    .getByRole('listitem', { name: /^Meaning \d+$/ })
  await expect(meanings.first()).toContainText('tun, tätigen, handeln, ausführen, erledigen')
  await expect(meanings.first()).toContainText('do, perform, carry out, run')
  await expect(meanings.nth(1)).toContainText('in einen bestimmten Zustand versetzen')
  await expect(meanings.nth(2)).toContainText('herstellen, produzieren, anfertigen')

  const fifth = meanings.nth(4)
  await expect(fifth).toContainText('koten oder urinieren')
  await expect(fifth.getByRole('list', { name: 'Usage labels' })).toHaveText('Euphemistic')
  await expect(meanings.first().getByRole('list', { name: 'Usage labels' })).toHaveCount(0)
})

test('synonyms that are list words link to their pages; the others are plain terms', async ({
  page,
}) => {
  await page.goto('/en/words/machen')

  const first = page
    .getByRole('list', { name: 'Dictionary meanings' })
    .getByRole('listitem', { name: 'Meaning 1' })
  const synonyms = first.getByRole('list', { name: 'Synonyms' })
  // erledigen is a list word outside the fixture: a plain term here.
  await expect(synonyms.getByText('erledigen', { exact: true })).toBeVisible()
  await expect(synonyms.getByRole('link', { name: 'erledigen' })).toHaveCount(0)

  await synonyms.getByRole('link', { name: 'tun', exact: true }).click()
  await expect(page).toHaveURL(/\/en\/words\/tun$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('tun')

  await expect(
    page.getByRole('list', { name: 'Top synonyms' }).getByRole('link', { name: 'machen' }),
  ).toHaveAttribute('href', '/en/words/machen')
})

test('a meaning with a topic of its own links to the words with that topic (#235)', async ({ page }) => {
  await page.goto('/en/words/machen')

  // The word itself is not about sport; only its twentieth meaning is.
  await expect(page.getByRole('navigation', { name: 'Learning topics' })).not.toContainText('Sport')
  const topics = page.getByRole('listitem', { name: 'Meaning 20', exact: true }).getByRole('list', { name: 'Topics of this meaning' })
  await topics.getByRole('link', { name: 'Sport' }).click()
  await expect(page).toHaveURL(/\/en\/words\?topic=sport$/)
})

test('a word that is more than its main type says so; the main type stays (#236)', async ({ page }) => {
  await page.goto('/en/words/schon')
  const facts = page.locator('dl', { has: page.getByText('In detail') })
  await expect(facts).toContainText('Word typeAdverb')
  await expect(facts).toContainText('In detailAdverb, Modal particle, Answer particle')

  await page.goto('/en/words/machen')
  await expect(page.getByText('In detail')).toHaveCount(0)
})

async function signInAsAdmin(request: APIRequestContext) {
  const login = await request.post('/api/users/login', {
    data: { email: 'admin@vashabid.local', password: 'change-me-in-development' },
  })
  expect(login.ok()).toBe(true)
}

type StoredMeaning = { definitionGerman: string; id: string; meaningId: string }

test('reordering meanings in the admin keeps their meaning ids', async ({ page, request }) => {
  // The admin is slow to compile on `next dev`.
  test.slow()
  // A word of its own, so imported words stay unedited for the other specs.
  await signInAsAdmin(request)
  // A run cut short leaves its word behind.
  await request.delete('/api/words?where[lemma][equals]=Bedeutungsprobewort')
  const created = await request.post('/api/words', {
    data: {
      _status: 'published',
      cefrLevel: 'A1',
      english: { meanings: [{ meaning: 'test' }] },
      headword: 'das Bedeutungsprobewort',
      lemma: 'Bedeutungsprobewort',
      meanings: [{ definitionGerman: 'erste Bedeutung' }, { definitionGerman: 'zweite Bedeutung' }],
      wordType: 'noun',
    },
  })
  expect(created.ok()).toBe(true)
  const word = (await created.json()).doc as { id: number; meanings: StoredMeaning[] }
  const [first, second] = word.meanings
  expect(first.meaningId).toMatch(/^[0-9a-f]{16}$/)
  expect(second.meaningId).toMatch(/^[0-9a-f]{16}$/)

  try {
    await page.goto('/admin/login')
    await page.getByLabel('Email').fill('admin@vashabid.local')
    await page.getByLabel('Password').fill('change-me-in-development')
    await page.getByRole('button', { name: 'Login' }).click()
    await expect(page).toHaveURL(/\/admin$/)

    await page.goto(`/admin/collections/words/${word.id}`)
    const firstRow = page.locator('#meanings-row-0')
    // The tab responds once the admin has hydrated.
    await expect(async () => {
      await page.getByRole('button', { name: 'Meanings', exact: true }).click()
      await expect(firstRow).toBeVisible({ timeout: 2_000 })
    }).toPass({ timeout: 20_000 })
    await firstRow.locator('.array-actions__button').first().click()
    await page.getByRole('button', { name: 'Move Down' }).click()
    await page.getByRole('button', { name: /^(Publish changes|Save)$/ }).click()
    await expect(page.getByText(/successfully/i).first()).toBeVisible()

    const reread = await request.get(`/api/words/${word.id}?depth=0&draft=true`)
    const meanings = ((await reread.json()) as { meanings: StoredMeaning[] }).meanings
    expect(meanings.map((meaning) => [meaning.definitionGerman, meaning.meaningId])).toEqual([
      ['zweite Bedeutung', second.meaningId],
      ['erste Bedeutung', first.meaningId],
    ])

    // A copy of a meaning moved above its original gets an id of its own.
    await page.locator('#meanings-row-0 .array-actions__button').first().click()
    await page.getByRole('button', { name: 'Duplicate' }).click()
    await expect(page.locator('#meanings-row-2')).toBeVisible()
    await page.locator('#meanings-row-1 .array-actions__button').first().click()
    await page.getByRole('button', { name: 'Move Up' }).click()
    await page.getByRole('button', { name: /^(Publish changes|Save)$/ }).click()

    // The first save's notice may still show: wait for the stored copy itself.
    const storedMeanings = async () =>
      ((await (await request.get(`/api/words/${word.id}?depth=0&draft=true`)).json()) as {
        meanings: StoredMeaning[]
      }).meanings
    await expect
      .poll(async () => (await storedMeanings()).map((meaning) => meaning.definitionGerman))
      .toEqual(['zweite Bedeutung', 'zweite Bedeutung', 'erste Bedeutung'])
    const afterCopy = await storedMeanings()
    expect(afterCopy[0].meaningId).toMatch(/^[0-9a-f]{16}$/)
    expect(afterCopy[0].meaningId).not.toBe(second.meaningId)
    expect(afterCopy.slice(1).map((meaning) => meaning.meaningId)).toEqual([second.meaningId, first.meaningId])
  } finally {
    await request.delete(`/api/words/${word.id}`)
  }
})
