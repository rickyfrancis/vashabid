import { readdirSync } from 'node:fs'
import { basename, dirname } from 'node:path'

/** A page with an address of its own needs an example here. */
const EXAMPLES: Record<string, string> = {
  'batches/[batch]': 'batches/1',
  'batches/[batch]/reading': 'batches/1/reading',
  'exams/lid/quiz/[topic]': 'exams/lid/quiz/staat',
  'exams/lid/test/[attempt]': 'exams/lid/test/1',
  'exams/dtz-b1/mock/[mock]': 'exams/dtz-b1/mock/1',
  'exams/dtz-b1/mock/[mock]/speaking': 'exams/dtz-b1/mock/1/speaking',
  'exams/dtz-b1/mock/[mock]/speaking/[task]/record': 'exams/dtz-b1/mock/1/speaking/1/record',
  'exams/dtz-b1/mock/forms/[form]/marks': 'exams/dtz-b1/mock/forms/1/marks',
  'exams/dtz-b1/practise/dictation/[task]': 'exams/dtz-b1/practise/dictation/1',
  'exams/dtz-b1/practise/listening/[task]': 'exams/dtz-b1/practise/listening/1',
  'exams/dtz-b1/practise/listening/attempt/[attempt]': 'exams/dtz-b1/practise/listening/attempt/1',
  'exams/dtz-b1/practise/reading/[task]': 'exams/dtz-b1/practise/reading/1',
  'exams/dtz-b1/practise/reading/attempt/[attempt]': 'exams/dtz-b1/practise/reading/attempt/1',
  'exams/dtz-b1/practise/sheets/[sheet]': 'exams/dtz-b1/practise/sheets/1',
  'exams/dtz-b1/practise/speaking/[task]': 'exams/dtz-b1/practise/speaking/1',
  'exams/dtz-b1/practise/speaking/[task]/record': 'exams/dtz-b1/practise/speaking/1/record',
  'exams/dtz-b1/practise/writing/[task]': 'exams/dtz-b1/practise/writing/1',
  'exams/dtz-b1/practise/learning/writing/how/[page]': 'exams/dtz-b1/practise/learning/writing/how/linking-words',
  'exams/dtz-b1/practise/learning/writing/letters/[key]': 'exams/dtz-b1/practise/learning/writing/letters/beispiel-heizung',
  'exams/dtz-b1/words/[topic]': 'exams/dtz-b1/words/wohnen',
  'grammar/[slug]': 'grammar/articles',
  'phrases/[slug]': 'phrases/es-tut-mir-leid',
  'scenarios/[slug]': 'scenarios/im-cafe-bestellen',
  'words/[slug]': 'words/der-mann',
}

/** Every page of the site, from its folder, as what follows `/en/` in its address; the home page is empty. */
export const SITE_PAGES = readdirSync('app/(frontend)/[locale]', { recursive: true })
  .map(String)
  .filter((file) => basename(file) === 'page.tsx' && !file.includes('[...rest]'))
  // A folder in brackets is a group of pages: no part of their address.
  .map((file) => dirname(file).split('/').filter((folder) => folder !== '.' && !/^\(.*\)$/.test(folder)).join('/'))
  .map((page) => EXAMPLES[page] ?? page)
  .sort()

// A page without an example would be visited with its folder's name in brackets.
const withoutExample = SITE_PAGES.filter((page) => page.includes('['))
if (withoutExample.length > 0) throw new Error(`Give these pages an example in EXAMPLES: ${withoutExample.join(', ')}`)

/** Whether only an account with the exam feature has this page: anybody else gets a 404 (#166). */
export const isExamPage = (page: string) => page === 'exams' || page.startsWith('exams/')

/** Pages a member without the exam feature, or a visitor, cannot open: they answer 404 (#166, #168). */
// The sign-out page is part of the new frame (#173): while that area is off, only admins have it.
export const isHiddenFromMembers = (page: string) => isExamPage(page) || page === 'admin-design' || page === 'sign-out'
