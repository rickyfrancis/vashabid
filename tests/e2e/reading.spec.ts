import { expect, test, type APIRequestContext } from '@playwright/test'

// The seed fixture holds the reading sentences of batches 1 and 10 and every
// graded-input link (#34). Batch 10 has no batch page in the fixture (only
// batch 1's words), but its reading page shows its sentences.

test("batch 10's reading page shows its sentences with recordings and tappable words", async ({ page }) => {
  await page.goto('/en/batches/10/reading')

  await expect(page.getByRole('heading', { level: 1, name: 'Reading after batch 10' })).toBeVisible()
  const sentences = page.getByTestId('reading-sentences').getByRole('listitem')
  await expect(sentences).toHaveCount(100)

  // Wörter's order, German marked as German, each with its translation.
  const first = sentences.first()
  await expect(first.locator('p[lang="de"]')).toHaveText('Meine Tante schenkte mir zu Weihnachten ein Buch.')
  await expect(first).toContainText('My aunt gave me a book for Christmas.')
  await expect(sentences.nth(1).locator('p[lang="de"]')).toHaveText('Ich beobachte wilde Vögel.')

  // Recordings: an audio player where Wörter has one.
  const recording = page.getByLabel('Recording of “Ist das Glas halb voll oder halb leer?”')
  await expect(recording).toHaveAttribute('src', 'https://tatoeba.org/audio/download/787719')
  await expect(page.locator('audio')).toHaveCount(3)
  // Each with its credit (#54).
  await expect(page.getByTestId('recording-credit')).toHaveCount(3)
  const credited = sentences.filter({ hasText: 'Ist das Glas halb voll oder halb leer?' })
  await expect(credited.getByRole('link', { name: /^driini/ })).toHaveAttribute(
    'href',
    'https://tatoeba.org/deu/user/profile/driini',
  )
  await expect(credited.getByRole('link', { name: /^CC BY-NC 4\.0/ })).toBeVisible()

  // Tap a word: its word page opens.
  await first.locator('p[lang="de"]').getByRole('link', { name: 'mir', exact: true }).click()
  await expect(page).toHaveURL(/\/en\/words\/mir$/)
})

test("the batch page links to its reading page, and the reading page back", async ({ page }) => {
  await page.goto('/en/batches/1')
  await page.getByRole('link', { name: 'Read and listen: sentences for batch 1' }).click()

  await expect(page).toHaveURL(/\/en\/batches\/1\/reading$/)
  await expect(page.getByTestId('reading-sentences').getByRole('listitem')).toHaveCount(100)
  await page.getByRole('link', { name: 'Batch 1', exact: true }).click()
  await expect(page).toHaveURL(/\/en\/batches\/1$/)
})

test('the reading page in the Bangla UI keeps the German sentences German', async ({ page }) => {
  await page.goto('/bn/batches/10/reading')

  await expect(page.getByRole('heading', { level: 1, name: 'ব্যাচ 10-এর পরে পড়া' })).toBeVisible()
  await expect(page.locator('p[lang="de"]').first()).toHaveText('Meine Tante schenkte mir zu Weihnachten ein Buch.')
})

test('a batch with neither a page nor reading sentences has no reading page', async ({ page }) => {
  await page.goto('/en/batches/11/reading')
  await expect(page.getByText('Page not found')).toBeVisible()
})

test('the graded-input page lists the links with the batch each fits from', async ({ page }) => {
  await page.goto('/en/batches')
  await page.getByRole('link', { name: 'Graded input: free news, videos and podcasts by batch' }).click()

  await expect(page).toHaveURL(/\/en\/graded-input$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Graded input' })).toBeVisible()
  const links = page.getByTestId('graded-input-links').getByRole('listitem')
  await expect(links).toHaveCount(23)

  // Wörter's order: the first fits batches 1–15, the last from batch 30.
  await expect(links.first()).toContainText('Nicos Weg A1')
  await expect(links.first()).toContainText('Batches 1–15')
  await expect(links.first()).toContainText('CEFR A1')
  await expect(links.last()).toContainText('From batch 30')

  const source = links.first().getByRole('link', { name: /Nicos Weg A1/ })
  await expect(source).toHaveAttribute('href', 'https://learngerman.dw.com/en/nicos-weg/c-36519789')
  await expect(source).toHaveAttribute('target', '_blank')
  await expect(source).toHaveAttribute('rel', 'noopener noreferrer')
})

async function signInAsAdmin(request: APIRequestContext) {
  const login = await request.post('/api/users/login', {
    data: { email: 'admin@vashabid.local', password: 'change-me-in-development' },
  })
  expect(login.ok()).toBe(true)
}

test("an editor's change to a reading sentence relinks it and marks it edited", async ({ request }) => {
  await signInAsAdmin(request)
  const found = await request.get('/api/reading-pool?where[importKey][equals]=902&depth=0')
  const [sentence] = (await found.json()).docs as { germanSentence: string; id: number }[]
  expect(sentence.germanSentence).toBe('Ich beobachte wilde Vögel.')

  try {
    const updated = await request.patch(`/api/reading-pool/${sentence.id}?depth=0`, {
      data: { germanSentence: 'Du beobachtest wilde Vögel.' },
    })
    expect(updated.ok()).toBe(true)
    const { doc } = (await updated.json()) as {
      doc: { edited: boolean; germanSentence: string; tokenLinks: { end: number; start: number; word: null | number }[] }
    }
    expect(doc.edited).toBe(true)
    const du = doc.tokenLinks[0]
    expect(doc.germanSentence.slice(du.start, du.end)).toBe('Du')
    expect(du.word).toEqual(expect.any(Number))
  } finally {
    // Back to Wörter's sentence for the other specs (relinked from the fixture's words, it stays edited).
    await request.patch(`/api/reading-pool/${sentence.id}`, { data: { germanSentence: 'Ich beobachte wilde Vögel.' } })
  }
})
