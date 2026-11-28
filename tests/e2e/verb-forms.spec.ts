import { expect, test } from '@playwright/test'

// Verb forms and properties (#21), on the seed fixture: batch 1 (gehen) plus
// sich freuen.

test('gehen shows its principal parts, auxiliary sein and the full conjugation', async ({ page }) => {
  const response = await page.goto('/en/words/gehen')

  expect(response?.ok()).toBe(true)
  const parts = page.getByTestId('verb-principal-parts')
  await expect(parts.getByText('Present (er/sie/es)').locator('..')).toContainText('geht')
  await expect(parts.getByText('Präteritum').locator('..')).toContainText('ging')
  await expect(parts.getByText('Partizip II').locator('..')).toContainText('gegangen')
  await expect(page.getByTestId('verb-auxiliary')).toContainText('Perfect with sein: ist gegangen')
  await expect(page.getByTestId('verb-type')).toContainText('Irregular (strong)')
  await expect(page.getByTestId('verb-type')).toContainText('Ablaut: e – i – a')

  // Every tense and mood, every person.
  for (const tense of [
    'Präsens',
    'Präteritum',
    'Perfekt',
    'Plusquamperfekt',
    'Futur I',
    'Futur II',
    'Konjunktiv I',
    'Konjunktiv II',
    'Konjunktiv II (würde)',
    'Imperativ',
  ]) {
    await expect(page.getByRole('table', { name: tense, exact: true })).toBeVisible()
  }
  await expect(page.getByRole('table', { name: 'Präsens' }).getByRole('row')).toHaveText([
    'ichgehe',
    'dugehst',
    'er/sie/esgeht',
    'wirgehen',
    'ihrgeht',
    'sie/Siegehen',
  ])
  await expect(page.getByRole('table', { name: 'Perfekt' }).getByRole('row').nth(2)).toHaveText(
    'er/sie/esist gegangen',
  )
  // Alternatives are kept.
  await expect(page.getByRole('table', { name: 'Imperativ' }).getByRole('row')).toHaveText([
    'dugeh! / gehe!',
    'ihrgeht!',
    'Siegehen Sie!',
  ])
})

test('sich freuen shows its reflexive use and its prepositions', async ({ page }) => {
  const response = await page.goto('/en/words/freuen')

  expect(response?.ok()).toBe(true)
  const reflexive = page.getByTestId('verb-reflexive')
  await expect(reflexive).toContainText('sich freuen')
  await expect(reflexive).toContainText('Often reflexive: 67% of its uses')
  const prepositions = page.getByTestId('verb-prepositions')
  await expect(prepositions.getByRole('listitem')).toHaveText([
    'auf + Akkusativ',
    'über + Akkusativ',
    'für + Akkusativ',
  ])
  await expect(page.getByTestId('verb-valency')).toContainText('Takes an object in the Akkusativ')
  await expect(page.getByTestId('verb-auxiliary')).toContainText('Perfect with haben: hat gefreut')
})

test('the verb section reads in Bangla too, and words that are not verbs have none', async ({ page }) => {
  await page.goto('/bn/words/freuen')
  await expect(page.getByRole('heading', { name: 'ক্রিয়াটি কীভাবে কাজ করে' })).toBeVisible()
  await expect(page.getByTestId('verb-reflexive')).toContainText('sich freuen')

  await page.goto('/en/words/die-frau')
  await expect(page.getByTestId('noun-forms')).toBeVisible()
  await expect(page.getByTestId('verb-forms')).toHaveCount(0)
})

test('in the admin, a verb’s measured figures are read-only and its forms editable', async ({ page }) => {
  const login = await page.request.post('/api/users/login', {
    data: { email: 'admin@vashabid.local', password: 'change-me-in-development' },
  })
  expect(login.ok()).toBe(true)
  const [freuen] = (
    await (await page.request.get('/api/words?where[slug][equals]=freuen&limit=1&depth=0')).json()
  ).docs as { id: number }[]

  await page.goto(`/admin/collections/words/${freuen.id}`)

  await expect(page.locator('#field-verb__partizip2')).toHaveValue('gefreut')
  await expect(page.locator('#field-verb__partizip2')).toBeEditable()
  await expect(page.locator('#field-verb__reflexiveShare')).toHaveValue('0.67')
  await expect(page.locator('#field-verb__reflexiveShare')).not.toBeEditable()
  const objectCases = page.locator('#field-verb__objectCases')
  await expect(objectCases).toContainText('Akkusativ')
  await expect(objectCases.locator('input')).toBeDisabled()
})
