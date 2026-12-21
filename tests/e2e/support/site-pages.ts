import { readdirSync } from 'node:fs'
import { basename, dirname } from 'node:path'

/** A page with an address of its own needs an example here. */
const EXAMPLES: Record<string, string> = {
  'batches/[batch]': 'batches/1',
  'batches/[batch]/reading': 'batches/1/reading',
  'exam/lid/quiz/[topic]': 'exam/lid/quiz/staat',
  'exam/lid/test/[attempt]': 'exam/lid/test/1',
  'exam/mock/[mock]': 'exam/mock/1',
  'exam/mock/[mock]/speaking': 'exam/mock/1/speaking',
  'exam/mock/[mock]/speaking/[task]/record': 'exam/mock/1/speaking/1/record',
  'exam/mock/forms/[form]/marks': 'exam/mock/forms/1/marks',
  'exam/practise/dictation/[task]': 'exam/practise/dictation/1',
  'exam/practise/listening/[task]': 'exam/practise/listening/1',
  'exam/practise/listening/attempt/[attempt]': 'exam/practise/listening/attempt/1',
  'exam/practise/reading/[task]': 'exam/practise/reading/1',
  'exam/practise/reading/attempt/[attempt]': 'exam/practise/reading/attempt/1',
  'exam/practise/speaking/[task]': 'exam/practise/speaking/1',
  'exam/practise/speaking/[task]/record': 'exam/practise/speaking/1/record',
  'exam/practise/writing/[task]': 'exam/practise/writing/1',
  'exam/practise/learning/writing/letters/[key]': 'exam/practise/learning/writing/letters/beispiel-heizung',
  'exam/words/[topic]': 'exam/words/wohnen',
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
export const isExamPage = (page: string) => page === 'exam' || page.startsWith('exam/')

/** Pages a member without the exam feature, or a visitor, cannot open: they answer 404 (#166, #168). */
// The sign-out page is part of the new frame (#173): while that area is off, only admins have it.
export const isHiddenFromMembers = (page: string) => isExamPage(page) || page === 'admin-design' || page === 'sign-out'
