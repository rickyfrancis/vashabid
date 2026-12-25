import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, test } from 'vitest'

import { examAppPath } from '@/features/exams/paths'
import type { ExamKey } from '@/features/exams/registry'

/** Every call of `revalidatePath` in the code, with the file it is in. */
const calls = readdirSync('src', { recursive: true })
  .map(String)
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
  .flatMap((file) => {
    const text = readFileSync(join('src', file), 'utf8')
    // A call that names neither a literal path nor a folder of an exam (`examAppPath`), with its type, shows as `null`.
    const literals = [...text.matchAll(/revalidatePath\((?:'([^']+)'|examAppPath\(((?:'[^']*'(?:, )?)*)\)), '(page|layout)'\)/g)].map(([, literal, args, type]) => {
      const [exam, ...segments] = [...(args ?? '').matchAll(/'([^']*)'/g)].map(([, value]) => value)
      return { file, path: literal ?? examAppPath(exam as ExamKey, ...segments), type }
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
