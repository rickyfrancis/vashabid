import { expect, request as requests, test, type APIRequestContext, type Page } from '@playwright/test'

// The seed fixture's 32 grammar topics, their 320 grammar examples, the word
// examples labelled with them and 867 exercises. personal-pronouns builds on
// no other topic; sein-haben builds on it; yes-no-questions builds on
// present-regular. Words outside the fixture are unlinked tokens, which never
// block a sentence.

const PASSWORD = 'a-long-enough-password'

/**
 * A vocabulary that reads 13 of personal-pronouns' sentences, 37 of
 * sein-haben's and 18 of yes-no-questions', but only 2 of present-regular's.
 */
const VOCABULARY = [
  'ich', 'du', 'er', 'sie', 'wir', 'ihr', 'es', 'sein', 'haben', 'wissen',
  'sagen', 'was', 'dass', 'nicht', 'der-die-das', 'wo', 'wie', 'dich',
]

function uniqueEmail(label: string) {
  return `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`
}

/** Signs up and takes onboarding's recommended learning options (the grammar path among them). */
async function signUpAndOnboard(page: Page, label: string) {
  await page.goto('/en/signup')
  await page.getByRole('textbox', { name: 'Display name' }).fill('Grammar Learner')
  await page.getByRole('textbox', { name: 'Email' }).fill(uniqueEmail(label))
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByTestId('signup-submit').click()
  await expect(page.getByTestId('onboarding-form')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: /Grammar path/ })).toBeChecked()
  await page.getByTestId('onboarding-submit').click()
  await expect(page).toHaveURL(/\/en$/)
}

type Found = { docs: { id: number }[] }

async function idsOf(request: APIRequestContext, path: string): Promise<number[]> {
  const response = await request.get(path)
  expect(response.ok()).toBe(true)
  return ((await response.json()) as Found).docs.map((doc) => doc.id)
}

/** Puts the words into the signed-in learner's vocabulary as known words, over REST as the learner. */
async function seedVocabulary(request: APIRequestContext, slugs: string[]) {
  const ids = await idsOf(request, `/api/words?where[slug][in]=${slugs.join(',')}&depth=0&limit=100`)
  expect(ids).toHaveLength(slugs.length)
  for (const word of ids) {
    const response = await request.post('/api/vocabulary', {
      data: { addedAt: new Date().toISOString(), addedHow: 'added-from-page', known: true, word },
    })
    expect(response.ok()).toBe(true)
  }
}

/**
 * Stores results for the given exercises for the signed-in learner, as if
 * answered earlier. Learners cannot write results through the API (the server
 * grades every answer), so an admin files them for the learner.
 */
async function seedResults(learner: APIRequestContext, results: { correct: boolean; exercise: number }[]) {
  const me = (await (await learner.get('/api/users/me')).json()) as { user: { id: number } }
  const admin = await requests.newContext({ baseURL: test.info().project.use.baseURL })
  const login = await admin.post('/api/users/login', {
    data: { email: 'admin@vashabid.local', password: 'change-me-in-development' },
  })
  expect(login.ok()).toBe(true)
  for (const { correct, exercise } of results) {
    const outcome = {
      answeredAt: new Date().toISOString(),
      correct,
      itemsRight: correct ? 1 : 0,
      itemsTotal: 1,
    }
    const response = await admin.post('/api/exercise-results', {
      data: { ...outcome, attempts: [outcome], exercise, grading: 'exact', learner: me.user.id },
    })
    expect(response.ok()).toBe(true)
  }
  await admin.dispose()
}

/** A mark as read: a screen-reader prefix ("On your grammar path: "), then the word shown. */
function shown(word: string) {
  return new RegExp(`: ${word}$`)
}

function markOf(page: Page, slug: string) {
  return page.getByTestId(`browse-grammar-${slug}`).getByTestId('grammar-mark')
}

function player(page: Page) {
  return page.getByRole('region', { name: 'Exercises' })
}

/** Moves the player to the exercise whose prompt has the text (the order is sorted, so it is looked for). */
async function goToExercise(page: Page, text: string) {
  const exercises = player(page)
  while (!(await exercises.getByText(text).isVisible())) {
    const next = exercises.getByRole('button', { name: 'Next exercise' })
    if (await next.isDisabled()) await exercises.getByRole('button', { name: 'Start again' }).click()
    else await next.click()
  }
}

async function answer(page: Page, value: string) {
  const exercises = player(page)
  await exercises.getByRole('textbox', { name: 'Blank 1' }).fill(value)
  await exercises.getByRole('button', { name: 'Check' }).click()
}

test('a learner sees topics become ready as their vocabulary grows, with their prerequisites', async ({ page }) => {
  await signUpAndOnboard(page, 'grammar-ready')

  await page.goto('/en/grammar')
  await expect(page.getByText(/Your grammar path is on/)).toBeVisible()
  await expect(markOf(page, 'personal-pronouns')).toHaveText(shown('Not yet'))

  await seedVocabulary(page.request, VOCABULARY)
  await page.reload()

  await expect(markOf(page, 'personal-pronouns')).toHaveText(shown('Ready'))
  // Builds on personal-pronouns, now ready.
  await expect(markOf(page, 'sein-haben')).toHaveText(shown('Ready'))
  await expect(markOf(page, 'present-regular')).toHaveText(shown('Not yet'))
  // 18 readable sentences, but it builds on present-regular, which is not ready.
  await expect(markOf(page, 'yes-no-questions')).toHaveText(shown('Not yet'))

  // Every topic stays readable, ready or not.
  await page.getByTestId('browse-grammar-yes-no-questions').getByRole('link').click()
  await expect(page.getByTestId('grammar-path-status').getByTestId('grammar-mark')).toHaveText(shown('Not yet'))
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
})

test('a learner does a ready topic’s exercises, retries one, and the topic is done', async ({ page }) => {
  await signUpAndOnboard(page, 'grammar-done')
  await seedVocabulary(page.request, VOCABULARY)
  const [topic] = await idsOf(page.request, '/api/grammar-topics?where[slug][equals]=personal-pronouns&depth=0')
  const exercises = await idsOf(page.request, `/api/grammar-exercises?where[topic][equals]=${topic}&sort=order&depth=0&limit=50`)
  expect(exercises).toHaveLength(12)
  // A learner cannot file a result of their own making through the API, nor a done mark.
  const forged = { answeredAt: new Date().toISOString(), correct: true, exercise: exercises[0], grading: 'exact' }
  expect((await page.request.post('/api/exercise-results', { data: forged })).status()).toBe(403)
  expect((await page.request.post('/api/grammar-done-marks', { data: { done: true, topic } })).status()).toBe(403)

  // The first two are done on the page; of the other ten, eight were right and two not.
  await seedResults(
    page.request,
    exercises.slice(2).map((exercise, index) => ({ correct: index >= 2, exercise })),
  )

  await page.goto('/en/grammar/personal-pronouns')
  const status = page.getByTestId('grammar-path-status')
  await expect(status.getByTestId('grammar-mark')).toHaveText(shown('Ready'))
  await expect(status.getByTestId('grammar-progress')).toHaveText(
    '10 of 12 exercises answered · 8 of 12 graded exercises right',
  )

  // A wrong answer is kept, and shown after a reload.
  await goToExercise(page, 'bin völlig missverstanden')
  await answer(page, 'ich')
  await expect(player(page).getByRole('status')).toHaveText('0 of 1 right')
  await expect(status.getByTestId('grammar-progress')).toHaveText(
    '11 of 12 exercises answered · 8 of 12 graded exercises right',
  )
  await page.reload()
  await goToExercise(page, 'bin völlig missverstanden')
  await expect(player(page).getByTestId('exercise-last-result')).toHaveText('Last time: not right')

  // The last exercise right: 9 of 12 is below 80%, so not done yet.
  await goToExercise(page, 'heute sehe')
  await answer(page, 'ich')
  await expect(status.getByTestId('grammar-progress')).toHaveText(
    '12 of 12 exercises answered · 9 of 12 graded exercises right',
  )
  await expect(status.getByTestId('grammar-mark')).toHaveText(shown('Ready'))

  // A retry replaces the latest result: 10 of 12 is at least 80%.
  await goToExercise(page, 'bin völlig missverstanden')
  await answer(page, 'Ich')
  await expect(player(page).getByRole('status')).toHaveText('All right!')
  await expect(status.getByTestId('grammar-mark')).toHaveText(shown('Done'))
  await expect(status).toContainText('You answered every exercise and got at least 80% of the graded ones right.')
  await expect(status.getByRole('button')).toHaveCount(0)

  await page.goto('/en/grammar')
  await expect(markOf(page, 'personal-pronouns')).toHaveText(shown('Done'))
})

test('a learner marks a topic done and not done again', async ({ page }) => {
  await signUpAndOnboard(page, 'grammar-mark')

  await page.goto('/en/grammar/dative')
  const status = page.getByTestId('grammar-path-status')
  await expect(status.getByTestId('grammar-mark')).toHaveText(shown('Not yet'))

  await status.getByRole('button', { name: 'Mark as done' }).click()
  await expect(status.getByTestId('grammar-mark')).toHaveText(shown('Done'))
  await expect(status).toContainText('You marked this topic done.')
  await page.reload()
  await expect(status.getByTestId('grammar-mark')).toHaveText(shown('Done'))
  await page.goto('/en/grammar')
  await expect(markOf(page, 'dative')).toHaveText(shown('Done'))

  await page.goto('/en/grammar/dative')
  await status.getByRole('button', { name: 'Mark as not done' }).click()
  await expect(status.getByTestId('grammar-mark')).toHaveText(shown('Not yet'))
  await page.reload()
  await expect(status.getByRole('button', { name: 'Mark as done' })).toBeVisible()
})

test('a visitor with the grammar path on sees topics ready from their first batch, and their results are not kept', async ({
  context,
  page,
}) => {
  // The grammar path on, current batch 1 (the learning options cookie, #35).
  await context.addCookies([{ name: 'vashabid_learning_options', url: 'http://localhost', value: '00100.1' }])
  await page.goto('/en/grammar')

  // First batch 1, builds on nothing.
  await expect(markOf(page, 'personal-pronouns')).toHaveText(shown('Ready'))
  // First batch 3.
  await expect(markOf(page, 'noun-gender')).toHaveText(shown('Not yet'))
  // First batch 1, but it builds on noun-gender.
  await expect(markOf(page, 'noun-plural')).toHaveText(shown('Not yet'))

  await page.goto('/en/grammar/personal-pronouns')
  await expect(page.getByTestId('grammar-path-status').getByRole('button')).toHaveCount(0)
  await expect(player(page)).toContainText('Your results are not kept without an account.')
})

test('the marks in Bangla', async ({ context, page }) => {
  await context.addCookies([{ name: 'vashabid_learning_options', url: 'http://localhost', value: '00100.1' }])
  await page.goto('/bn/grammar')

  await expect(markOf(page, 'personal-pronouns')).toHaveText(shown('প্রস্তুত'))
  await expect(markOf(page, 'noun-gender')).toHaveText(shown('এখনও নয়'))
})

test('without the grammar path the list and topic pages show no marks', async ({ page }) => {
  await page.goto('/en/grammar')
  await expect(page.getByTestId('browse-grammar-personal-pronouns')).toBeVisible()
  await expect(page.getByTestId('grammar-mark')).toHaveCount(0)

  await page.goto('/en/grammar/personal-pronouns')
  await expect(page.getByTestId('grammar-path-status')).toHaveCount(0)
})
