import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'

/**
 * "Leben in Deutschland" (#152) on the seed's invented example catalogue: the tab, the federal state, a quiz by topic,
 * question cards and a test as the real one, on a narrow phone and with the keyboard.
 */
test.use({ viewport: { height: 740, width: 360 } })

const password = 'a-long-enough-password'

/** The example's right options, by the start of their question. */
const rightOption: [string, string][] = [
  ['In Ihrem Haus brennt es', 'die Feuerwehr'],
  ['Wie heißt die Hauptstadt', 'Berlin'],
  ['Wo beantragt man', 'im Bürgeramt'],
  ['Was zeigt dieses Bild', 'einen Briefkasten'],
  ['Wohin gehört eine leere Glasflasche', 'in den Glascontainer'],
  ['Frauen und Männer sind', 'Frauen und Männer haben die gleichen Rechte.'],
  ['Wie nennt man einen Ort', 'Kita'],
  ['An welchem Tag', 'am Sonntag'],
  ['Welcher Berg in Bayern', 'die Zugspitze'],
]

async function account(browser: Browser, name: string) {
  const email = `${name}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  const context = await browser.newContext()
  try {
    const signedIn = await context.request.post('/api/users/login', { data: { email: 'admin@vashabid.local', password: 'change-me-in-development' } })
    expect(signedIn.ok()).toBe(true)
    const created = await context.request.post('/api/users', {
      data: { accountStatus: 'active', displayName: 'LiD learner', email, exams: ['dtz-b1', 'lid'], features: [], startPage: 'dtz-b1', password, role: 'learner', supportMode: 'en', uiLocale: 'en' },
    })
    expect(created.status()).toBe(201)
  } finally {
    await context.close()
  }
  return email
}

async function signIn(page: Page, email: string) {
  await page.goto('/en/login')
  await page.locator('input[name=email]').fill(email)
  await page.locator('input[name=password]').fill(password)
  await page.getByTestId('login-submit').click()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1$/)
}

async function fitsTheScreen(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
}

/** The right option of a question on the page, or a wrong one. */
async function optionFor(group: Locator, right: boolean): Promise<Locator> {
  const text = (await group.locator('p').first().textContent()) ?? ''
  const found = rightOption.find(([start]) => text.includes(start))
  expect(found, text).toBeDefined()
  const labels = group.locator('label')
  return (right ? labels.filter({ hasText: found![1] }) : labels.filter({ hasNotText: found![1] })).first().getByRole('radio')
}

/** Chooses with the keyboard: the focus on the option, then Space. */
async function choose(radio: Locator) {
  await radio.focus()
  await radio.press('Space')
  await expect(radio).toBeChecked()
}

/** A picture on the page has loaded from its private address. */
async function pictureLoaded(page: Page) {
  const picture = page.getByRole('img', { name: /gelber Kasten/ })
  await expect(picture).toBeVisible()
  await expect(picture).toHaveAttribute('src', /^\/en\/exams\/lid\/picture\/\d+$/)
  expect(await picture.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true)
}

test('the tab, a quiz by topic, question cards and a test as the real one', async ({ browser, page }) => {
  test.slow()
  await signIn(page, await account(browser, 'exam-lid'))

  // The plan for the day has it, or says there was no time for it today.
  await expect(page.getByText(/Leben in Deutschland: questions and tests/).first()).toBeVisible()

  await page.getByRole('navigation', { name: 'Exam practice' }).getByRole('link', { name: 'Exams' }).click()
  // The plan of Today links to it as well, and Today stays on the screen until the hub is there.
  await expect(page).toHaveURL(/\/en\/exams$/)
  await page.getByRole('main').getByRole('link', { name: /^Leben in Deutschland/ }).click()
  await expect(page).toHaveURL(/\/en\/exams\/lid$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Leben in Deutschland' })).toBeVisible()
  await expect(page.getByText('You know 0 of 8 questions.')).toBeVisible()
  await expect(page.getByText('Choose your federal state below to practise its questions.')).toBeVisible()
  await fitsTheScreen(page)

  // Without a state there is no test.
  await page.getByRole('button', { name: 'Begin a test' }).click()
  await expect(page.getByText('Choose your federal state first: 3 of the questions are about it.')).toBeVisible()

  // The state: then its questions are asked too.
  await page.getByRole('combobox', { name: 'Your federal state' }).selectOption({ label: 'Bayern' })
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved.')).toBeVisible()
  await page.reload()
  await expect(page.getByText('You know 0 of 9 questions.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Das Bundesland' })).toBeVisible()

  // A quiz: no clock, the right answer after each question.
  await page.getByRole('link', { name: 'Staat und Verfassungsorgane' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Staat und Verfassungsorgane' })).toBeVisible()
  await expect(page.getByRole('timer')).toHaveCount(0)
  await choose(await optionFor(page.getByRole('radiogroup'), false))
  await page.getByRole('button', { name: 'Check' }).press('Enter')
  await expect(page.getByRole('status')).toHaveText('Not right')
  await expect(page.getByText('Right answer:')).toBeVisible()
  await fitsTheScreen(page)
  await page.getByRole('button', { name: 'Next' }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Question 2 of 2' })).toBeFocused()
  await choose(await optionFor(page.getByRole('radiogroup'), true))
  await page.getByRole('button', { name: 'Check' }).press('Enter')
  await expect(page.getByRole('status')).toHaveText('Right')
  await page.getByRole('button', { name: 'See the result' }).press('Enter')
  await expect(page.getByRole('heading', { name: '1 of 2 right' })).toBeFocused()

  // The quiz with the picture.
  await page.goto('/en/exams/lid/quiz/gesellschaft')
  for (let number = 1; number <= 5; number += 1) {
    await expect(page.getByRole('heading', { name: `Question ${number} of 5` })).toBeVisible()
    if (await page.getByRole('img').count()) await pictureLoaded(page)
    await choose(await optionFor(page.getByRole('radiogroup'), true))
    await page.getByRole('button', { name: 'Check' }).click()
    await page.getByRole('button', { name: number === 5 ? 'See the result' : 'Next' }).click()
  }
  await expect(page.getByRole('heading', { name: '5 of 5 right' })).toBeVisible()

  // Question cards: a right answer at the first time can be "I know this".
  await page.goto('/en/exams/lid/cards')
  await expect(page.getByRole('heading', { name: 'Card 1 of 9' })).toBeVisible()
  await choose(await optionFor(page.getByRole('radiogroup'), true))
  await page.getByRole('button', { name: 'Check' }).click()
  await page.getByRole('button', { name: 'I know this' }).click()
  await expect(page.getByRole('heading', { name: 'Card 2 of 9' })).toBeFocused()
  await page.goto('/en/exams/lid')
  await expect(page.getByText('You know 1 of 9 questions.')).toBeVisible()

  // The test: the server's clock, no key, then the score with the wrong answers.
  await page.getByRole('button', { name: 'Begin a test' }).click()
  await expect(page).toHaveURL(/\/en\/exams\/lid\/test\/\d+$/)
  await expect(page.getByRole('timer', { name: 'Time left' })).toHaveText(/^(60:00|59:\d\d)$/)
  const questions = page.getByRole('radiogroup')
  await expect(questions).toHaveCount(9)
  await fitsTheScreen(page)
  for (let index = 0; index < 9; index += 1) await choose(await optionFor(questions.nth(index), index !== 0))
  await expect(page.getByText('Your answers are saved.')).toBeVisible()
  await expect(page.getByText('Right answer:')).toHaveCount(0)
  // Away and back: the answers stay, and so does the time.
  await page.reload()
  await expect(page.getByText('9 of 9 answered')).toBeVisible()
  await page.getByRole('button', { name: 'Hand in' }).click()
  await expect(page.getByRole('heading', { name: '8 of 9 right' })).toBeVisible()
  await expect(page.getByText('Passed: 5 right answers are needed.')).toBeVisible()
  await expect(page.getByText('Enough for naturalisation: 5 right answers are needed.')).toBeVisible()
  const wrong = page.getByRole('region', { name: 'Your wrong answers' })
  await expect(wrong.getByRole('radiogroup')).toHaveCount(1)
  await expect(wrong.getByText('Right answer:')).toBeVisible()
  await fitsTheScreen(page)

  await page.getByRole('link', { name: 'Back to the overview' }).click()
  await expect(page.getByText(/8 of 9 right · passed · enough for naturalisation/)).toBeVisible()

  // In Bangla the interface changes; the questions and the topics stay German.
  await page.goto('/bn/exams/lid')
  await expect(page.getByRole('heading', { name: 'আপনি কতদূর এগিয়েছেন' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Staat und Verfassungsorgane' }).locator('[lang="de"]')).toHaveCount(1)
  await fitsTheScreen(page)
})
