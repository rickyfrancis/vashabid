import { describe, expect, test } from 'vitest'

import { landingPage, startPageHref, startPageOf } from './start-page'

const user = { accountStatus: 'active', exams: ['dtz-b1', 'lid'] } as const

describe('where an account starts (#213)', () => {
  test.each([
    ['the regular home, which is the default', { ...user, startPage: 'home' }, 'home', '/', '/bn'],
    ['the regular home where nothing is stored', user, 'home', '/', '/bn'],
    ['the DTZ it chose', { ...user, startPage: 'dtz-b1' }, 'dtz-b1', '/exams/dtz-b1', '/bn/exams/dtz-b1'],
    ['"Leben in Deutschland" it chose', { ...user, startPage: 'lid' }, 'lid', '/exams/lid', '/bn/exams/lid'],
    ['the home once the exam is taken away', { ...user, exams: ['dtz-b1'], startPage: 'lid' }, 'home', '/', '/bn'],
    ['the home for a suspended account', { ...user, accountStatus: 'suspended', startPage: 'lid' }, 'home', '/', '/bn'],
    ['the home for anything stored that is no start page', { ...user, startPage: '/elsewhere' }, 'home', '/', '/bn'],
  ])('is %s', (_what, account, chosen, href, landing) => {
    expect([startPageOf(account as never), startPageHref(account as never), landingPage(account as never, 'bn')]).toEqual([chosen, href, landing])
  })

  test('is the home for nobody', () => {
    expect([startPageHref(null), startPageHref(undefined), landingPage(undefined, 'en')]).toEqual(['/', '/', '/en'])
  })
})
