import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

// gehen is a seed fixture word (batch 1 of Wörter) with 14 examples and 3
// news sentences.

test("the word page of gehen shows its examples in Wörter's order with translations", async ({ page }) => {
  await page.goto('/en/words/gehen')

  const examples = page.getByRole('region', { name: 'German examples' }).getByRole('listitem')
  await expect(examples).toHaveCount(14)
  await expect(examples.nth(0)).toContainText('Ich gehe nicht.')
  await expect(examples.nth(0)).toContainText("I'm not going.")
  await expect(examples.nth(0)).toContainText('Learner sentence')
  await expect(examples.nth(1)).toContainText('Sind sie gegangen?')
  await expect(examples.nth(1)).toContainText('Have they gone?')
  await expect(examples.nth(5)).toContainText('Die Sitzung geht bis ein Uhr.')
  await expect(examples.nth(5)).toContainText('Dictionary')
  await expect(examples.nth(13)).toContainText('Als Maria kam, war Peter bereits gegangen.')

  // A recording link plays in an audio element; Vashabid stores no audio.
  await expect(examples.nth(0).locator('audio')).toHaveAttribute(
    'src',
    'https://tatoeba.org/audio/download/745993',
  )
  await expect(examples.nth(2).locator('audio')).toHaveCount(0)
})

test('the word page of gehen shows its news sentences apart, with the article link and date', async ({ page }) => {
  await page.goto('/en/words/gehen')

  const news = page.getByRole('region', { name: 'Seen in the news' })
  const sentences = news.getByRole('listitem')
  await expect(sentences).toHaveCount(3)
  await expect(sentences.nth(0)).toContainText('Warum ist das so, und wie geht das?')
  await expect(sentences.nth(0)).toContainText('June 20, 2024')
  await expect(sentences.nth(0).getByRole('link', { name: /derstandard\.at/ })).toHaveAttribute(
    'href',
    /^https:\/\/www\.derstandard\.at\/story\/3000000225044/,
  )
  await expect(page.getByRole('region', { name: 'German examples' })).not.toContainText(
    'Warum ist das so',
  )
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

type Found = { docs: { germanSentence: string; id: number }[]; totalDocs: number }

test('the examples list in the admin filters by word, kind and recording', async ({ page, request }) => {
  test.slow()
  await signInAsAdmin(request)
  const gehen = (await (await request.get('/api/words?where[slug][equals]=gehen&depth=0')).json()) as {
    docs: { id: number }[]
  }
  const gehenID = gehen.docs[0].id
  const count = async (query: string) =>
    ((await (await request.get(`/api/examples?${query}&depth=0&limit=1`)).json()) as Found).totalDocs

  // The filters as the admin list sends them, checked against the stored examples.
  expect(await count(`where[word][equals]=${gehenID}`)).toBe(17)
  expect(await count(`where[word][equals]=${gehenID}&where[kind][equals]=news-sentence`)).toBe(3)
  expect(await count(`where[word][equals]=${gehenID}&where[hasRecording][equals]=true`)).toBe(4)

  await signInToAdmin(page)
  await page.goto(
    `/admin/collections/examples?limit=50&where[and][0][word][equals]=${gehenID}&where[and][1][hasRecording][equals]=true`,
  )
  const rows = page.locator('table tbody tr')
  await expect(rows).toHaveCount(4)
  await expect(page.locator('table')).toContainText('Ich gehe nicht.')
  await expect(page.locator('table')).not.toContainText('Er wollte nicht, dass sie ging.')

  // The filter builder shows the filters and offers the example kind too.
  await page.getByRole('button', { name: 'Filters' }).click()
  const conditions = page.locator('.condition__field')
  await expect(conditions.nth(0)).toContainText('Word')
  await expect(conditions.nth(1)).toContainText('Has recording')
  await conditions.nth(1).click()
  await expect(page.locator('.rs__option', { hasText: /^Example kind$/ })).toBeVisible()
})

type StoredMeaning = { definitionGerman: string; meaningId: string }

test("an editor changes an example's meaning from a list of the word's meanings", async ({ page, request }) => {
  test.slow()
  // A word and an example of their own, so the fixture's examples stay unedited.
  await signInAsAdmin(request)
  await request.delete('/api/words?where[lemma][equals]=Beispielprobewort')
  const created = await request.post('/api/words', {
    data: {
      _status: 'published',
      cefrLevel: 'A1',
      english: { meanings: [{ meaning: 'test' }] },
      headword: 'das Beispielprobewort',
      lemma: 'Beispielprobewort',
      meanings: [
        { definitionGerman: 'erste Bedeutung', englishTerms: [{ term: 'first' }] },
        { definitionGerman: 'zweite Bedeutung', englishTerms: [{ term: 'second' }] },
      ],
      wordType: 'noun',
    },
  })
  expect(created.ok()).toBe(true)
  const word = (await created.json()).doc as { id: number; meanings: StoredMeaning[] }
  const [first, second] = word.meanings

  const madeExample = await request.post('/api/examples', {
    data: {
      _status: 'published',
      germanSentence: 'Das Beispielprobewort steht hier.',
      kind: 'learner-sentence',
      meaningId: first.meaningId,
      order: 0,
      word: word.id,
    },
  })
  expect(madeExample.ok()).toBe(true)
  const example = (await madeExample.json()).doc as { id: number }

  try {
    // A meaning id the word doesn't have is refused.
    const wrong = await request.patch(`/api/examples/${example.id}`, { data: { meaningId: 'ffffffffffffffff' } })
    expect(wrong.status()).toBe(400)

    await signInToAdmin(page)
    await page.goto(`/admin/collections/examples/${example.id}`)
    const picker = page.getByRole('combobox', { name: 'Meaning' })
    await expect(picker.locator('option')).toHaveText([
      'No particular meaning',
      '1. erste Bedeutung (first)',
      '2. zweite Bedeutung (second)',
    ])
    await expect(picker).toHaveValue(first.meaningId)
    await picker.selectOption({ label: '2. zweite Bedeutung (second)' })
    await page.getByRole('button', { name: /^(Publish changes|Save)$/ }).click()
    await expect(page.getByText(/successfully/i).first()).toBeVisible()

    await expect
      .poll(async () => {
        const stored = await request.get(`/api/examples/${example.id}?depth=0&draft=true`)
        return ((await stored.json()) as { meaningId: string }).meaningId
      })
      .toBe(second.meaningId)
  } finally {
    await request.delete(`/api/examples/${example.id}`)
    await request.delete(`/api/words/${word.id}`)
  }
})
