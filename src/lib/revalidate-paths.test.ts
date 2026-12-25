import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, test } from 'vitest'

import { examAppPath, examsHubAppPath } from '@/features/exams/paths'
import type { ExamKey } from '@/features/exams/registry'

/** Every call of `revalidatePath` in the code, with the file it is in. */
const calls = readdirSync('src', { recursive: true })
  .map(String)
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
  .flatMap((file) => {
    const text = readFileSync(join('src', file), 'utf8')
    // A call that names neither a literal path nor a folder of an exam (`examAppPath`), with its type, shows as `null`.
    const literals = [...text.matchAll(/revalidatePath\((?:'([^']+)'|(examsHubAppPath)|examAppPath\(((?:'[^']*'(?:, )?)*)\)), '(page|layout)'\)/g)].map(([, literal, hub, args, type]) => {
      const [exam, ...segments] = [...(args ?? '').matchAll(/'([^']*)'/g)].map(([, value]) => value)
      return { file, path: literal ?? (hub ? examsHubAppPath : examAppPath(exam as ExamKey, ...segments)), type }
    })
    const others = text.split('revalidatePath(').length - 1 - literals.length
    return [...literals, ...Array.from({ length: others }, () => ({ file, path: null, type: null }))]
  })

/**
 * Next.js finds what `revalidatePath` names by the folders under `app/`, route groups included (#166): a path that
 * names no file there clears nothing, and a page goes on showing what it showed. Each call names a literal path and
 * its type: with `page`, the page in that folder; with `layout`, every page below it, with or without a layout file
 * (`/`: everything).
 */
describe('revalidatePath', () => {
  test('is called somewhere', () => {
    expect(calls.length).toBeGreaterThan(10)
  })

  test.each(calls.map(({ file, path, type }) => [`${file}: ${path} (${type})`, path, type] as const))('%s names pages under app/', (_, path, type) => {
    expect(path, 'a literal path and its type').not.toBeNull()
    if (type === 'page') return expect(existsSync(join('app', path!, 'page.tsx')), `app${path}/page.tsx`).toBe(true)
    const below = existsSync(join('app', path!)) ? readdirSync(join('app', path!), { recursive: true }).map(String) : []
    expect(below.some((file) => file.endsWith('page.tsx')), `a page below app${path}`).toBe(true)
  })
})

/** Whether the call clears the page whose folder under app/ this is. */
const covers = ({ path, type }: (typeof calls)[number], page: string) => (type === 'page' ? page === path : page === path || page.startsWith(`${path}/`))

/**
 * Where a date of the learner shows (#215): each exam's home says it or plans by it, and the hub lists it. An action
 * that saves one clears all of these.
 */
describe('saving a date of an exam', () => {
  const HUB = '/(frontend)/[locale]/exams/(hub)'
  const TODAY = '/(frontend)/[locale]/exams/dtz-b1/(overview)'
  const LID = '/(frontend)/[locale]/exams/lid/(overview)'

  test.each([
    ['features/exam-area/lid/actions.ts', [HUB, LID, TODAY]],
    ['features/exam-area/today-actions.ts', [HUB, TODAY]],
  ])('%s clears %j', (action, pages) => {
    const own = calls.filter(({ file }) => file === action)

    for (const page of pages) {
      expect(existsSync(join('app', page, 'page.tsx')), page).toBe(true)
      expect(own.some((call) => covers(call, page)), page).toBe(true)
    }
  })
})
