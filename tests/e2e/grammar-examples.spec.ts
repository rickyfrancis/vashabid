import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

// The seed fixture's 32 grammar topics bring their 10 example sentences each
// (noun-gender's first: "Wer ist das Mädchen da?", with a recording), and its
// word examples the grammar topics in them (gehen's "Sind sie gegangen?":
// yes/no questions and the Perfekt with sein).

test("a grammar topic page shows its 10 example sentences in Wörter's order", async ({ page }) => {
  await page.goto('/en/grammar/noun-gender')

  const examples = page.getByRole('region', { name: 'Examples' }).getByRole('listitem')
  await expect(examples).toHaveCount(10)
  await expect(examples.nth(0)).toContainText('Wer ist das Mädchen da?')
  await expect(examples.nth(0)).toContainText("Who's that girl?")
  await expect(examples.nth(0).getByText('Wer ist das Mädchen da?')).toHaveAttribute('lang', 'de')
  await expect(examples.nth(0).locator('audio')).toHaveAttribute('src', 'https://tatoeba.org/audio/download/68679')
  // The recording's credit (#54): Wörter has no link for this speaker, so their Tatoeba profile.
  await expect(examples.nth(0).getByRole('link', { name: /^gretelen/ })).toHaveAttribute(
    'href',
    'https://tatoeba.org/en/user/profile/gretelen',
  )
  await expect(examples.nth(0).getByRole('link', { name: /^CC BY-NC 4\.0/ })).toHaveAttribute(
    'href',
    'https://creativecommons.org/licenses/by-nc/4.0/',
  )
  await expect(examples.nth(1)).toContainText('Hast du die Familie Jackson gekannt?')
  await expect(examples.nth(1).locator('audio')).toHaveCount(0)
  await expect(examples.nth(9)).toContainText('Er sah mir die Überraschung an.')
})

test('an example on a word page lists its grammar topics, linked to the topic pages', async ({ page }) => {
  await page.goto('/en/words/gehen')

  const examples = page.getByRole('region', { name: 'German examples' }).getByRole('listitem')
  await expect(examples).toHaveCount(14)
  const grammar = examples.nth(1).getByRole('group', { name: 'Grammar in this sentence' })
  await expect(grammar.getByRole('link')).toHaveText(['Yes/no questions', 'Perfekt with sein'])
  // A dictionary example Wörter found no grammar topic in lists none.
  await expect(examples.nth(5).getByRole('group', { name: 'Grammar in this sentence' })).toHaveCount(0)

  await grammar.getByRole('link', { name: 'Perfekt with sein' }).click()
  await expect(page).toHaveURL(/\/en\/grammar\/perfekt-sein$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Perfekt with sein')
  await expect(page.getByRole('region', { name: 'Examples' }).getByRole('listitem')).toHaveCount(10)
})

test('both show in the Bangla UI', async ({ page }) => {
  await page.goto('/bn/words/gehen')
  await expect(page.getByRole('group', { name: 'এই বাক্যের ব্যাকরণ' }).first()).toBeVisible()

  await page.goto('/bn/grammar/noun-gender')
  await expect(page.getByRole('region', { name: 'উদাহরণ' }).getByRole('listitem')).toHaveCount(10)
})

async function signInAsAdmin(request: APIRequestContext) {
  const login = await request.post('/api/users/login', {
    data: { email: 'admin@vashabid.local', password: 'change-me-in-development' },
  })
  expect(login.ok()).toBe(true)
}

async function signInToAdmin(page: Page) {
  await page.goto('/admin/login')
  await page.getByLabel('Email').fill('admin@vashabid.local')
  await page.getByLabel('Password').fill('change-me-in-development')
  await page.getByRole('button', { name: 'Login' }).click()
  await expect(page).toHaveURL(/\/admin$/)
}

type Found = { docs: { id: number }[]; totalDocs: number }

test('the examples list in the admin filters by grammar topic, and an example has a word or a topic', async ({
  page,
  request,
}) => {
  test.slow()
  await signInAsAdmin(request)
  const topics = (await (await request.get('/api/grammar-topics?where[slug][equals]=noun-gender&depth=0')).json()) as Found
  const nounGenderID = topics.docs[0].id
  const count = async (query: string) =>
    ((await (await request.get(`/api/examples?${query}&depth=0&limit=1`)).json()) as Found).totalDocs

  // The topic's own examples, and every example the topic is found in (its own among them).
  expect(await count(`where[grammarTopic][equals]=${nounGenderID}`)).toBe(10)
  expect(await count(`where[grammarTopics][equals]=${nounGenderID}`)).toBeGreaterThan(10)

  // Neither or both owners are refused.
  const gehen = (await (await request.get('/api/words?where[slug][equals]=gehen&depth=0')).json()) as Found
  const both = await request.post('/api/examples', {
    data: {
      _status: 'published',
      germanSentence: 'Ein Satz mit zwei Besitzern.',
      grammarTopic: nounGenderID,
      kind: 'learner-sentence',
      word: gehen.docs[0].id,
    },
  })
  expect(both.status()).toBe(400)
  const neither = await request.post('/api/examples', {
    data: { _status: 'published', germanSentence: 'Ein Satz ohne Besitzer.', kind: 'learner-sentence' },
  })
  expect(neither.status()).toBe(400)

  await signInToAdmin(page)
  await page.goto(`/admin/collections/examples?limit=50&where[and][0][grammarTopic][equals]=${nounGenderID}`)
  const rows = page.locator('table tbody tr')
  await expect(rows).toHaveCount(10)
  await expect(page.locator('table thead')).toContainText('Grammar topic')
  // The owner column shows the topic (by its English title).
  await expect(rows.first()).toContainText('Noun gender')
  await expect(page.locator('table')).toContainText('Wer ist das Mädchen da?')

  // The filter builder offers the grammar topics in an example too.
  await page.getByRole('button', { name: 'Filters' }).click()
  const condition = page.locator('.condition__field').first()
  await expect(condition).toContainText('Grammar topic')
  await condition.click()
  await expect(page.locator('.rs__option', { hasText: /^Grammar topics in it$/ })).toBeVisible()
})
