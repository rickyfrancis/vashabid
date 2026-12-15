import { expect, test, type Page } from '@playwright/test'

/** The topic page's exercise player. */
function player(page: Page) {
  return page.getByRole('region', { name: 'Exercises' })
}

async function skip(page: Page, exercises: number) {
  for (let step = 0; step < exercises; step++) {
    await player(page).getByRole('button', { name: 'Next exercise' }).click()
  }
}

/**
 * Waits until the page has stopped scrolling (it scrolls smoothly): the scroll
 * position stays the same for several frames in a row.
 */
async function scrollingStopped(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let position = window.scrollY
        let still = 0
        const frame = () => {
          still = window.scrollY === position ? still + 1 : 0
          position = window.scrollY
          if (still === 10) resolve()
          else requestAnimationFrame(frame)
        }
        requestAnimationFrame(frame)
      }),
  )
}

test('a fill-in accepts the answer Wörter lists as an alternative and rejects a wrong case', async ({ page }) => {
  await page.goto('/en/grammar/imperative')

  const exercises = player(page)
  await expect(exercises.getByText('Set 1 of 1 · Exercise 1 of 14')).toBeVisible()
  await expect(exercises.getByText('Das brave Mädchen: Bitte,')).toBeVisible()
  // The word bank.
  await expect(exercises.getByRole('list', { name: 'Word bank' })).toContainText('schicken')

  await exercises.getByRole('textbox', { name: 'Blank 1' }).fill('schicke')
  await exercises.getByRole('button', { name: 'Check' }).click()
  await expect(exercises.getByRole('status')).toHaveText('All right!')
  // The checked answer stays as checked until try again.
  await expect(exercises.getByRole('textbox', { name: 'Blank 1' })).not.toBeEditable()

  await exercises.getByRole('button', { name: 'Try again' }).click()
  await exercises.getByRole('textbox', { name: 'Blank 1' }).fill('Schick')
  await exercises.getByRole('button', { name: 'Check' }).click()
  await expect(exercises.getByRole('status')).toHaveText('0 of 1 right')
  await expect(exercises.getByText('Answer: schick')).toBeVisible()
})

test('a multiple choice names the right answer after a wrong choice', async ({ page }) => {
  await page.goto('/en/grammar/nominative')

  const exercises = player(page)
  await exercises.getByRole('radio', { name: 'einem Schloss' }).check()
  await exercises.getByRole('button', { name: 'Check' }).click()

  await expect(exercises.getByRole('status')).toHaveText('Not right. The answer is Die schöne Königin.')
})

test('a model-answer exercise shows the model to compare after answering', async ({ page }) => {
  await page.goto('/en/grammar/verb-second')

  const exercises = player(page)
  await expect(exercises.getByText('Die böse Königin läuft schnell nach Hause.')).toHaveCount(0)
  await exercises.getByRole('textbox', { name: 'Blank 1' }).fill('Die böse Königin läuft nach Hause.')
  await exercises.getByRole('button', { name: 'Show the model answer' }).click()

  await expect(exercises.getByText('Die böse Königin läuft schnell nach Hause.')).toBeVisible()
  await expect(exercises.getByRole('status')).toContainText('Compare your answer with the model answer.')
})

test('a drag text works with the mouse and with the keyboard, set by set', async ({ page }) => {
  await page.goto('/en/grammar/genitive')

  await skip(page, 10)
  const exercises = player(page)
  await expect(exercises.getByText('Set 2 of 3 · Exercise 1 of 2')).toBeVisible()
  const words = exercises.getByRole('list', { name: 'Words to place' })

  // Mouse: drag "einer" onto blank 1. The browser starts no drag while the page
  // scrolls, so both are in view and at rest before the mouse is pressed.
  const einer = words.getByRole('button', { name: 'einer', exact: true })
  const blank = exercises.getByRole('button', { name: 'Blank 1, empty' })
  await blank.scrollIntoViewIfNeeded()
  await scrollingStopped(page)
  await expect(einer).toBeInViewport({ ratio: 1 })
  await expect(blank).toBeInViewport({ ratio: 1 })
  await einer.dragTo(blank)
  await expect(exercises.getByRole('button', { name: 'Blank 1: einer' })).toBeVisible()

  // Keyboard: choose "des", then blank 3.
  await words.getByRole('button', { name: 'des', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(exercises.getByRole('status')).toHaveText('Selected: des. Now choose a blank.')
  await exercises.getByRole('button', { name: 'Blank 3, empty' }).focus()
  await page.keyboard.press('Enter')
  await expect(exercises.getByRole('button', { name: 'Blank 3: des' })).toBeVisible()

  await exercises.getByRole('button', { name: 'Check' }).click()
  await expect(exercises.getByRole('status')).toHaveText('2 of 11 right')
  await expect(exercises.getByText('Answer: Übung')).toBeVisible()
})

test('a mark-words exercise counts the words found', async ({ page }) => {
  await page.goto('/en/grammar/separable-verbs')

  await skip(page, 12)
  const exercises = player(page)
  await expect(exercises.getByText('Set 2 of 2 · Exercise 1 of 1')).toBeVisible()
  await exercises.getByRole('button', { name: 'steht', exact: true }).click()
  await exercises.getByRole('button', { name: 'auf', exact: true }).click()
  await exercises.getByRole('button', { name: 'Check' }).click()

  await expect(exercises.getByRole('status')).toHaveText('2 of 16 words found')
  await expect(exercises.getByRole('button', { name: 'zieht, should be marked' })).toBeVisible()
  await expect(exercises.getByRole('button', { name: 'Next exercise' })).toBeDisabled()
})

test('the player speaks Bangla on the Bangla site', async ({ page }) => {
  await page.goto('/bn/grammar/imperative')

  const exercises = page.getByRole('region', { name: 'অনুশীলনী' })
  await expect(exercises.getByRole('button', { name: 'মিলিয়ে দেখুন' })).toBeVisible()
  await expect(exercises.getByRole('textbox', { name: 'ফাঁকা ঘর ১' })).toBeVisible()
})
