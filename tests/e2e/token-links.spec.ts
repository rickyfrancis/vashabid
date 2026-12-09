import { expect, test, type APIRequestContext } from '@playwright/test'

// The seed fixture's examples carry token links (#24): every word of a
// sentence links to its word page.

test('tapping “ging” in an example opens the word page of gehen', async ({ page }) => {
  await page.goto('/en/words/um')

  const sentence = page.locator('p[lang="de"]', { hasText: 'Er ging ins Bad, um zu duschen.' })
  await expect(sentence).toBeVisible()
  // The page's own word is marked, not linked.
  await expect(sentence.getByRole('link', { name: 'um', exact: true })).toHaveCount(0)

  await sentence.getByRole('link', { name: 'ging', exact: true }).click()

  await expect(page).toHaveURL(/\/en\/words\/gehen$/)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('gehen')
})

test('a sentence is one tab stop; the arrow keys move between its words', async ({ page }) => {
  await page.goto('/en/words/um')

  const sentence = page.locator('p[lang="de"]', { hasText: 'Er ging ins Bad, um zu duschen.' })
  const links = sentence.getByRole('link')
  await links.first().focus()
  await expect(links.first()).toHaveText('Er')
  await page.keyboard.press('ArrowRight')
  await expect(links.nth(1)).toBeFocused()
  await expect(links.nth(1)).toHaveText('ging')
  await page.keyboard.press('Enter')

  await expect(page).toHaveURL(/\/en\/words\/gehen$/)
})

async function signInAsAdmin(request: APIRequestContext) {
  const login = await request.post('/api/users/login', {
    data: { email: 'admin@vashabid.local', password: 'change-me-in-development' },
  })
  expect(login.ok()).toBe(true)
}

test('"hide vulgar and offensive words" hides a sentence that contains such a word, on another word’s page', async ({
  page,
  request,
}) => {
  test.slow()
  // Words of their own: no fixture word is vulgar or offensive.
  await signInAsAdmin(request)
  for (const lemma of ['Derbsatzprobewort', 'Harmlossatzprobewort']) {
    await request.delete(`/api/words?where[lemma][equals]=${lemma}`)
  }
  const createWord = async (lemma: string, usageLabels: string[]) => {
    const created = await request.post('/api/words', {
      data: {
        _status: 'published',
        cefrLevel: 'B2',
        english: { meanings: [{ meaning: 'test' }] },
        headword: `das ${lemma}`,
        lemma,
        meanings: [{ definitionGerman: 'Bedeutung', usageLabels }],
        wordType: 'noun',
      },
    })
    expect(created.ok()).toBe(true)
    return (await created.json()).doc as { id: number; slug: string }
  }
  const vulgar = await createWord('Derbsatzprobewort', ['vulgar'])
  const harmless = await createWord('Harmlossatzprobewort', [])
  const sentenceText = 'Das Harmlossatzprobewort ist kein Derbsatzprobewort.'
  // Saved in the admin's API: the save links the sentence's words.
  const madeExample = await request.post('/api/examples', {
    data: {
      _status: 'published',
      germanSentence: sentenceText,
      kind: 'learner-sentence',
      order: 0,
      word: harmless.id,
    },
  })
  expect(madeExample.ok()).toBe(true)
  const example = (await madeExample.json()).doc as { id: number }

  const hideOption = page.getByRole('checkbox', { name: /^Hide vulgar and offensive words/ })
  const saveSettings = async () => {
    await page.getByTestId('learning-options-save').click()
    await expect(page.getByTestId('learning-options-saved')).toBeVisible()
  }
  const sentence = page.locator('p[lang="de"]', { hasText: sentenceText })

  try {
    // The plain view: the sentence is shown, its vulgar word linked.
    await page.goto(`/en/words/${harmless.slug}`)
    await expect(sentence).toBeVisible()
    await expect(sentence.getByRole('link', { name: 'Derbsatzprobewort' })).toHaveAttribute(
      'href',
      `/en/words/${vulgar.slug}`,
    )

    // The option on: the sentence disappears, and the page says so.
    await page.goto('/en/settings')
    await hideOption.check()
    await saveSettings()
    await page.goto(`/en/words/${harmless.slug}`)
    await expect(page.getByTestId('word-hidden-examples')).toContainText('1 example is hidden')
    await expect(sentence).toHaveCount(0)

    // Off again: the sentence returns.
    await page.goto('/en/settings')
    await hideOption.uncheck()
    await saveSettings()
    await page.goto(`/en/words/${harmless.slug}`)
    await expect(sentence).toBeVisible()
    await expect(page.getByTestId('word-hidden-examples')).toHaveCount(0)
  } finally {
    await request.delete(`/api/examples/${example.id}`)
    await request.delete(`/api/words/${vulgar.id}`)
    await request.delete(`/api/words/${harmless.id}`)
  }
})

test('a sentence whose vulgar word was archived stays hidden with the option on; with it off the word is no link', async ({
  page,
  request,
}) => {
  test.slow()
  await signInAsAdmin(request)
  for (const lemma of ['Archivsatzprobewort', 'Nachbarsatzprobewort']) {
    await request.delete(`/api/words?where[lemma][equals]=${lemma}`)
  }
  const createWord = async (lemma: string, usageLabels: string[]) => {
    const created = await request.post('/api/words', {
      data: {
        _status: 'published',
        cefrLevel: 'B2',
        english: { meanings: [{ meaning: 'test' }] },
        headword: `das ${lemma}`,
        lemma,
        meanings: [{ definitionGerman: 'Bedeutung', usageLabels }],
        wordType: 'noun',
      },
    })
    expect(created.ok()).toBe(true)
    return (await created.json()).doc as { id: number; slug: string }
  }
  const vulgar = await createWord('Archivsatzprobewort', ['vulgar'])
  const neighbour = await createWord('Nachbarsatzprobewort', [])
  const madeExample = await request.post('/api/examples', {
    data: { _status: 'published', germanSentence: 'Das Nachbarsatzprobewort ist kein Archivsatzprobewort.', kind: 'learner-sentence', order: 0, word: neighbour.id },
  })
  expect(madeExample.ok()).toBe(true)
  const example = (await madeExample.json()).doc as { id: number }
  const sentenceText = 'Das Nachbarsatzprobewort ist kein Archivsatzprobewort!'
  // Archived after the sentence linked it: it leaves the public pages, its label stays.
  const archived = await request.patch(`/api/words/${vulgar.id}`, { data: { lifecycleStatus: 'archived' } })
  expect(archived.ok()).toBe(true)
  // An editor then changes only the punctuation: the relink keeps the archived word (round 3).
  const edited = await request.patch(`/api/examples/${example.id}`, { data: { germanSentence: sentenceText } })
  expect(edited.ok()).toBe(true)

  const hideOption = page.getByRole('checkbox', { name: /^Hide vulgar and offensive words/ })
  const saveSettings = async () => {
    await page.getByTestId('learning-options-save').click()
    await expect(page.getByTestId('learning-options-saved')).toBeVisible()
  }
  const sentence = page.locator('p[lang="de"]', { hasText: sentenceText })

  try {
    await page.goto('/en/settings')
    await hideOption.check()
    await saveSettings()
    await page.goto(`/en/words/${neighbour.slug}`)
    await expect(page.getByTestId('word-hidden-examples')).toContainText('1 example is hidden')
    await expect(sentence).toHaveCount(0)

    await page.goto('/en/settings')
    await hideOption.uncheck()
    await saveSettings()
    await page.goto(`/en/words/${neighbour.slug}`)
    await expect(sentence).toBeVisible()
    await expect(sentence.getByRole('link', { name: 'Archivsatzprobewort' })).toHaveCount(0)
    await expect(sentence.getByRole('link', { name: 'ist' })).toBeVisible()
  } finally {
    await request.delete(`/api/examples/${example.id}`)
    await request.delete(`/api/words/${vulgar.id}`)
    await request.delete(`/api/words/${neighbour.id}`)
  }
})

test('an editor changes a sentence in the admin: its words are linked again on save', async ({ page, request }) => {
  test.slow()
  await signInAsAdmin(request)
  await request.delete('/api/words?where[lemma][equals]=Neusatzprobewort')
  const created = await request.post('/api/words', {
    data: {
      _status: 'published',
      cefrLevel: 'A1',
      english: { meanings: [{ meaning: 'test' }] },
      headword: 'das Neusatzprobewort',
      lemma: 'Neusatzprobewort',
      meanings: [{ definitionGerman: 'Bedeutung' }],
      wordType: 'noun',
    },
  })
  expect(created.ok()).toBe(true)
  const word = (await created.json()).doc as { id: number; slug: string }
  const madeExample = await request.post('/api/examples', {
    data: {
      _status: 'published',
      germanSentence: 'Das Neusatzprobewort ist hier.',
      kind: 'learner-sentence',
      order: 0,
      word: word.id,
    },
  })
  expect(madeExample.ok()).toBe(true)
  const example = (await madeExample.json()).doc as { id: number }

  try {
    await page.goto('/admin/login')
    await page.getByLabel('Email').fill('admin@vashabid.local')
    await page.getByLabel('Password').fill('change-me-in-development')
    await page.getByRole('button', { name: 'Login' }).click()
    await expect(page).toHaveURL(/\/admin$/)

    await page.goto(`/admin/collections/examples/${example.id}`)
    await page.getByLabel('German sentence').fill('Ich ging mit dem Neusatzprobewort.')
    await page.getByRole('button', { name: /^(Publish changes|Save)$/ }).click()
    await expect(page.getByText(/successfully/i).first()).toBeVisible()

    await page.goto(`/en/words/${word.slug}`)
    const sentence = page.locator('p[lang="de"]', { hasText: 'Ich ging mit dem Neusatzprobewort.' })
    await expect(sentence.getByRole('link', { name: 'ging', exact: true })).toHaveAttribute('href', '/en/words/gehen')
  } finally {
    await request.delete(`/api/examples/${example.id}`)
    await request.delete(`/api/words/${word.id}`)
  }
})

test('tapping “ging” in a grammar topic’s example opens the word page of gehen', async ({ page }) => {
  await page.goto('/en/grammar/possessives')

  const sentence = page
    .getByRole('region', { name: 'Examples' })
    .locator('p[lang="de"]', { hasText: 'Mein Vater ging nach China.' })
  await expect(sentence).toBeVisible()
  await sentence.getByRole('link', { name: 'ging', exact: true }).click()

  await expect(page).toHaveURL(/\/en\/words\/gehen$/)
})

test('"hide vulgar and offensive words" hides a grammar topic’s example that contains such a word', async ({
  page,
  request,
}) => {
  test.slow()
  await signInAsAdmin(request)
  await request.delete('/api/words?where[lemma][equals]=Derbgrammatikprobewort')
  const topics = await request.get('/api/grammar-topics?where[slug][equals]=possessives&depth=0')
  const topic = ((await topics.json()) as { docs: { id: number }[] }).docs[0]
  expect(topic).toBeDefined()
  const created = await request.post('/api/words', {
    data: {
      _status: 'published',
      cefrLevel: 'B2',
      english: { meanings: [{ meaning: 'test' }] },
      headword: 'das Derbgrammatikprobewort',
      lemma: 'Derbgrammatikprobewort',
      meanings: [{ definitionGerman: 'Bedeutung', usageLabels: ['offensive'] }],
      wordType: 'noun',
    },
  })
  expect(created.ok()).toBe(true)
  const vulgar = (await created.json()).doc as { id: number; slug: string }
  const sentenceText = 'Mein Derbgrammatikprobewort ging nach Hause.'
  // A topic's own example, saved through the API: the save links its words.
  const madeExample = await request.post('/api/examples', {
    data: { _status: 'published', germanSentence: sentenceText, grammarTopic: topic.id, kind: 'learner-sentence', order: 99 },
  })
  expect(madeExample.ok()).toBe(true)
  const example = (await madeExample.json()).doc as { id: number }

  const hideOption = page.getByRole('checkbox', { name: /^Hide vulgar and offensive words/ })
  const saveSettings = async () => {
    await page.getByTestId('learning-options-save').click()
    await expect(page.getByTestId('learning-options-saved')).toBeVisible()
  }
  const sentence = page.locator('p[lang="de"]', { hasText: sentenceText })

  try {
    await page.goto('/en/grammar/possessives')
    await expect(sentence.getByRole('link', { name: 'Derbgrammatikprobewort' })).toHaveAttribute(
      'href',
      `/en/words/${vulgar.slug}`,
    )

    await page.goto('/en/settings')
    await hideOption.check()
    await saveSettings()
    await page.goto('/en/grammar/possessives')
    await expect(page.getByTestId('grammar-hidden-examples')).toContainText('1 example is hidden')
    await expect(sentence).toHaveCount(0)

    await page.goto('/en/settings')
    await hideOption.uncheck()
    await saveSettings()
    await page.goto('/en/grammar/possessives')
    await expect(sentence).toBeVisible()
  } finally {
    await request.delete(`/api/examples/${example.id}`)
    await request.delete(`/api/words/${vulgar.id}`)
  }
})
